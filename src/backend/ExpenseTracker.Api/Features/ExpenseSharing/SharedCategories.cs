using System.Text;
using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;
using IDbContextTransaction = Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction;

namespace ExpenseTracker.Api.Features.ExpenseSharing;

public sealed class SharedCategories(Database db)
{
    public sealed record Connection(Guid Id, User Partner, bool CategoriesSynchronized);

    public Task<Connection?> FindConnection(User user, CancellationToken ct) =>
        (from member in db.ExpenseSharingMembers
         join other in db.ExpenseSharingMembers on member.ConnectionId equals other.ConnectionId
         join partner in db.Users on other.UserId equals partner.Id
         where member.UserId == user.Id && other.UserId != user.Id
         select new Connection(member.ConnectionId, partner, member.CategoriesSynchronized))
            .AsNoTracking().SingleOrDefaultAsync(ct);

    public async Task<(IDbContextTransaction Transaction, Connection? Connection)> LockConnection(User user, CancellationToken ct)
    {
        var connection = await FindConnection(user, ct);
        while (true)
        {
            var transaction = await db.LockUser(user, ct, connection?.Partner.TelegramId);
            try
            {
                var current = await FindConnection(user, ct);
                if (current?.Partner.Id == connection?.Partner.Id) return (transaction, current);
                connection = current;
            }
            catch
            {
                await transaction.DisposeAsync();
                throw;
            }
            await transaction.DisposeAsync();
        }
    }

    public async Task SynchronizeExisting(User user, CancellationToken ct)
    {
        var (locked, connection) = await LockConnection(user, ct);
        await using var transaction = locked;
        if (connection is null) throw new ApiError("not_found", 404);
        await Synchronize(user.Id, connection.Partner.Id, ct);
        await db.ExpenseSharingMembers.Where(x => x.ConnectionId == connection.Id && !x.CategoriesSynchronized)
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.CategoriesSynchronized, true), ct);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }

    public async Task Synchronize(Guid userId, Guid partnerId, CancellationToken ct)
    {
        var categories = await db.Categories.Where(x => x.UserId == userId || x.UserId == partnerId)
            .OrderBy(x => x.Id).ToArrayAsync(ct);
        var own = categories.Where(x => x.UserId == userId).ToList();
        var partner = categories.Where(x => x.UserId == partnerId).ToList();

        Match(own, partner, (left, right) => left.SharingKey is not null && left.SharingKey == right.SharingKey);
        Match(own, partner, (left, right) => left.Code is not null && left.Code == right.Code);
        Match(own, partner, (left, right) => NameMatches(left, right));
        foreach (var category in own) Copy(category, partnerId);
        foreach (var category in partner) Copy(category, userId);
    }

    public async Task PairNew(Category category, Guid partnerId, CancellationToken ct)
    {
        var partner = await db.Categories.Where(x => x.UserId == partnerId).OrderBy(x => x.Id).ToArrayAsync(ct);
        var usedKeys = await db.Categories.Where(x => x.UserId == category.UserId && x.SharingKey != null)
            .Select(x => x.SharingKey).ToArrayAsync(ct);
        var match = partner.FirstOrDefault(x => !usedKeys.Contains(x.SharingKey) && NameMatches(category, x));
        if (match is null) Copy(category, partnerId);
        else Link(category, match);
    }

    public async Task<Dictionary<Guid, Guid>> MapToOwn(Guid userId, Guid partnerId, CancellationToken ct)
    {
        return await (from local in db.Categories
                           join remote in db.Categories on local.SharingKey equals remote.SharingKey
                           where local.UserId == userId && remote.UserId == partnerId && local.SharingKey != null
                           select new { Remote = remote.Id, Local = local.Id }).ToDictionaryAsync(x => x.Remote, x => x.Local, ct);
    }

    private static bool NameMatches(Category left, Category right) => string.Equals(
        left.Name.Trim().Normalize(NormalizationForm.FormC), right.Name.Trim().Normalize(NormalizationForm.FormC),
        StringComparison.OrdinalIgnoreCase);

    private static void Match(List<Category> own, List<Category> partner, Func<Category, Category, bool> matches)
    {
        foreach (var category in own.ToArray())
        {
            var match = partner.Find(other => matches(category, other));
            if (match is null) continue;
            if (category.SharingKey is null || category.SharingKey != match.SharingKey) Link(category, match);
            own.Remove(category);
            partner.Remove(match);
        }
    }

    private static void Link(Category left, Category right) => left.SharingKey = right.SharingKey = Guid.NewGuid();

    private void Copy(Category source, Guid userId)
    {
        var copy = new Category
        {
            UserId = userId,
            Name = source.Name,
            Code = source.Code,
            Icon = source.Icon,
            Archived = source.Archived,
        };
        source.SharingKey ??= Guid.NewGuid();
        copy.SharingKey = source.SharingKey;
        db.Categories.Add(copy);
    }
}
