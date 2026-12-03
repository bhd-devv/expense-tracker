using ExpenseTracker.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;
using IDbContextTransaction = Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction;

namespace ExpenseTracker.Api.Features.ExpenseSharing;

public sealed record FinanceSharingFilter(Partnerships.Connection Connection, bool IncludeOwn)
{
    public User Partner => Connection.Partner;
}

public sealed class Partnerships(Database db)
{
    public sealed record Connection(Guid Id, User Partner);

    public Task<Connection?> FindConnection(User user, CancellationToken ct) =>
        (from member in db.ExpenseSharingMembers
         join other in db.ExpenseSharingMembers on member.ConnectionId equals other.ConnectionId
         join partner in db.Users on other.UserId equals partner.Id
         where member.UserId == user.Id && other.UserId != user.Id
         select new Connection(member.ConnectionId, partner))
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
                if (current?.Id == connection?.Id) return (transaction, current);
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

    public IQueryable<Guid> ActiveConnection(Guid userId) => db.ExpenseSharingMembers
        .Where(x => x.UserId == userId).Select(x => x.ConnectionId);

    public static string CategoryScope(Guid userId, Guid categoryOwnerId, Guid? categoryConnectionId, Guid? activeConnectionId) =>
        categoryConnectionId is null ? (categoryOwnerId == userId ? "mine" : "partner")
        : categoryConnectionId == activeConnectionId ? "shared" : "history";
}
