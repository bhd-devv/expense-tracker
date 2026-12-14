using ExpenseTracker.Api.Features.Chess;
using ExpenseTracker.Api.Features.Planner;
using ExpenseTracker.Api.Features.Users;
using Microsoft.EntityFrameworkCore;
using ExpenseTracker.Api.Features.ExpenseSharing;
using ExpenseTracker.Api.Features.Auth;

namespace ExpenseTracker.Api.Infrastructure;

public sealed class User
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public long TelegramId { get; set; }
    public string Language { get; set; } = "uk";
    public string Theme { get; set; } = "auto";
    public string TimeZone { get; set; } = "Europe/Kyiv";
    public string Currency { get; set; } = "UAH";
    public bool AiConsent { get; set; } = true;
    public string InputMode { get; set; } = "ai";
    public string? ChessUsername { get; set; }
    public int Version { get; set; } = 1;
}

public sealed class Category
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public string Name { get; set; } = "";
    public string? Code { get; set; }
    public string? Icon { get; set; }
    public Guid? ConnectionId { get; set; }
    public decimal? MonthlyLimit { get; set; }
    public string? LimitCurrency { get; set; }
    public bool Archived { get; set; }
    public bool Deleted { get; set; }
    public int Version { get; set; } = 1;
}

public sealed class Expense
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid CategoryId { get; set; }
    public decimal Amount { get; set; }
    public string Currency { get; set; } = "UAH";
    public string Description { get; set; } = "";
    public DateOnly Date { get; set; }
    public string Source { get; set; } = "mini_app";
    public bool Deleted { get; set; }
    public int Version { get; set; } = 1;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class IncomeCategory
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string Name { get; set; } = "";
    public string Icon { get; set; } = "tags";
    public string CreateHash { get; set; } = "";
    public bool Deleted { get; set; }
    public int Version { get; set; } = 1;
}

public sealed class Income
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid CategoryId { get; set; }
    public decimal Amount { get; set; }
    public string Description { get; set; } = "";
    public DateOnly Date { get; set; }
    public string CreateHash { get; set; } = "";
    public bool Deleted { get; set; }
    public int Version { get; set; } = 1;
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class Draft
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public Guid RequestId { get; set; }
    public string InputHash { get; set; } = "";
    public string Source { get; set; } = "mini_app";
    public string InputKind { get; set; } = "text";
    public string Transcript { get; set; } = "";
    public decimal? Amount { get; set; }
    public string Description { get; set; } = "";
    public string Currency { get; set; } = "UAH";
    public Guid? CategoryId { get; set; }
    public DateOnly Date { get; set; }
    public string Status { get; set; } = "processing";
    public string? ErrorCode { get; set; }
    public int Version { get; set; } = 1;
    public DateTimeOffset ExpiresAt { get; set; }
    public Guid? ExpenseId { get; set; }
}

public sealed class SavingsAccount
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid? ConnectionId { get; set; }
    public string Name { get; set; } = "";
    public string? OriginalName { get; set; }
    public string? Icon { get; set; }
    public decimal? BalanceLimit { get; set; }
    public string Currency { get; set; } = "UAH";
    public decimal Added { get; set; }
    public decimal Spent { get; set; }
    public bool Deleted { get; set; }
    public int Version { get; set; } = 1;
}

public sealed class SavingsEntry
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid AccountId { get; set; }
    public string Kind { get; set; } = "deposit";
    public decimal Amount { get; set; }
    public DateOnly Date { get; set; }
    public string Description { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public bool Deleted { get; set; }
}

public sealed class RecurringTask
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string Name { get; set; } = "";
    public int IntervalDays { get; set; }
    public DateOnly StartDate { get; set; }
    public string? Icon { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public bool Deleted { get; set; }
    public int Version { get; set; } = 1;
}

public sealed class TaskCompletion
{
    public Guid UserId { get; set; }
    public Guid TaskId { get; set; }
    public DateOnly Date { get; set; }
}

public sealed class Session
{
    public string Id { get; set; } = "";
    public byte[] Ticket { get; set; } = [];
    public DateTimeOffset ExpiresAt { get; set; }
}

public sealed class AuthProof
{
    public string Id { get; set; } = "";
    public DateTimeOffset ExpiresAt { get; set; }
}

// Compatibility storage only: chat workflows have been removed. Preserve existing data/schema.
public sealed class Conversation
{
    public Guid UserId { get; set; }
    public string State { get; set; } = "idle";
    public string? EntityId { get; set; }
    public string? Field { get; set; }
    public int Version { get; set; } = 1;
    public DateTimeOffset ExpiresAt { get; set; }
}

public sealed class Delivery
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Kind { get; set; } = "inbox";
    public string DedupeKey { get; set; } = "";
    public string Payload { get; set; } = "{}";
    public DateTimeOffset AvailableAt { get; set; } = DateTimeOffset.UtcNow;
    public Guid? Lease { get; set; }
    public DateTimeOffset? LeaseUntil { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }
    public int Attempts { get; set; }
}

// Compatibility storage only: there is no active seed endpoint or service.
public sealed class DemoSeed
{
    public Guid UserId { get; set; }
    public DateOnly Period { get; set; }
    public int ExpenseCount { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class Database(DbContextOptions<Database> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Expense> Expenses => Set<Expense>();
    public DbSet<ExpenseSharingInvite> ExpenseSharingInvites => Set<ExpenseSharingInvite>();
    public DbSet<ExpenseSharingMember> ExpenseSharingMembers => Set<ExpenseSharingMember>();
    public DbSet<IncomeCategory> IncomeCategories => Set<IncomeCategory>();
    public DbSet<Income> Incomes => Set<Income>();
    public DbSet<Draft> Drafts => Set<Draft>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<AuthProof> AuthProofs => Set<AuthProof>();
    public DbSet<WebAppLoginCode> WebAppLoginCodes => Set<WebAppLoginCode>();
    public DbSet<Conversation> Conversations => Set<Conversation>();
    public DbSet<Delivery> Deliveries => Set<Delivery>();
    public DbSet<DemoSeed> DemoSeeds => Set<DemoSeed>();
    public DbSet<SavingsAccount> SavingsAccounts => Set<SavingsAccount>();
    public DbSet<SavingsEntry> SavingsEntries => Set<SavingsEntry>();
    public DbSet<RecurringTask> RecurringTasks => Set<RecurringTask>();
    public DbSet<PlannerItem> PlannerItems => Set<PlannerItem>();
    public DbSet<TaskCompletion> TaskCompletions => Set<TaskCompletion>();
    public DbSet<ChessGame> ChessGames => Set<ChessGame>();
    public DbSet<ChessExplanation> ChessExplanations => Set<ChessExplanation>();

    // Serialize short mutations for an owner. Acquire two owner locks in a consistent order.
    public async Task<Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction> LockUser(User user, CancellationToken ct, long? otherTelegramId = null)
    {
        var transaction = await Database.BeginTransactionAsync(ct);
        try
        {
            var first = Math.Min(user.TelegramId, otherTelegramId ?? user.TelegramId);
            await Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock({first})", ct);
            if (otherTelegramId is { } other && other != user.TelegramId)
            {
                var second = Math.Max(user.TelegramId, other);
                await Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock({second})", ct);
            }
            return transaction;
        }
        catch { await transaction.DisposeAsync(); throw; }
    }

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<WebAppLoginCode>(entity =>
        {
            entity.HasKey(x => x.UserId);
            entity.HasOne<User>().WithMany().HasForeignKey(x => x.UserId);
            entity.Property(x => x.CodeHash).HasMaxLength(64);
            entity.HasIndex(x => x.CodeHash).IsUnique();
        });
        model.Entity<ExpenseSharingInvite>(entity =>
        {
            entity.HasKey(x => x.UserId);
            entity.HasOne<User>().WithMany().HasForeignKey(x => x.UserId);
            entity.Property(x => x.CodeHash).HasMaxLength(64);
            entity.HasIndex(x => x.CodeHash).IsUnique();
        });
        model.Entity<ExpenseSharingMember>(entity =>
        {
            entity.HasKey(x => x.UserId);
            entity.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(x => x.ConnectionId);
        });
        model.Entity<IncomeCategory>(entity =>
        {
            entity.HasOne<User>().WithMany().HasForeignKey(x => x.UserId);
            entity.Property(x => x.Name).HasMaxLength(60);
            entity.Property(x => x.Icon).HasMaxLength(60);
            entity.Property(x => x.CreateHash).HasMaxLength(64);
            entity.Property(x => x.Version).IsConcurrencyToken();
        });
        model.Entity<Income>(entity =>
        {
            entity.Property(x => x.Amount).HasPrecision(20, 4);
            entity.Property(x => x.Description).HasMaxLength(500);
            entity.Property(x => x.CreateHash).HasMaxLength(64);
            entity.Property(x => x.Version).IsConcurrencyToken();
            entity.HasIndex(x => new { x.UserId, x.Deleted, x.Date, x.Id });
            entity.HasOne<IncomeCategory>().WithMany().HasForeignKey(x => new { x.UserId, x.CategoryId })
                .HasPrincipalKey(x => new { x.UserId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(t => t.HasCheckConstraint("positive_income_amount", "\"Amount\" > 0"));
        });
        model.Entity<PlannerItem>(entity =>
        {
            entity.HasKey(x => new { x.UserId, x.Id });
            entity.HasOne<User>().WithMany().HasForeignKey(x => x.UserId);
            entity.Property(x => x.Title).HasMaxLength(120);
            entity.Property(x => x.Notes).HasMaxLength(1000);
            entity.Property(x => x.Priority).HasMaxLength(10);
            entity.Property(x => x.NoticeState).HasMaxLength(12);
            entity.Property(x => x.Version).IsConcurrencyToken();
            entity.HasIndex(x => x.NoticeAfter)
                .HasFilter("\"Notify\" AND NOT \"Deleted\" AND \"CompletedAt\" IS NULL AND \"NoticeState\" IS NULL");
        });
        model.Entity<RecurringTask>(entity =>
        {
            entity.HasAlternateKey(x => new { x.UserId, x.Id });
            entity.HasOne<User>().WithMany().HasForeignKey(x => x.UserId);
            entity.Property(x => x.Name).HasMaxLength(120);
            entity.Property(x => x.Icon).HasMaxLength(40);
            entity.Property(x => x.Version).IsConcurrencyToken();
            entity.HasIndex(x => new { x.UserId, x.Deleted, x.CreatedAt, x.Id });
            entity.ToTable(t => t.HasCheckConstraint("valid_task_interval", "\"IntervalDays\" IN (1, 2, 3, 7)"));
        });
        model.Entity<TaskCompletion>(entity =>
        {
            entity.HasKey(x => new { x.UserId, x.Date, x.TaskId });
            entity.HasIndex(x => new { x.UserId, x.TaskId });
            entity.HasOne<RecurringTask>().WithMany().HasForeignKey(x => new { x.UserId, x.TaskId })
                .HasPrincipalKey(x => new { x.UserId, x.Id }).OnDelete(DeleteBehavior.Cascade);
        });
        model.Entity<ChessGame>(entity =>
        {
            entity.HasKey(x => x.Id);
            entity.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            entity.Property(x => x.Pgn).HasMaxLength(20000);
            entity.Property(x => x.MovesJson).HasColumnType("jsonb");
            entity.Property(x => x.White).HasMaxLength(120);
            entity.Property(x => x.Black).HasMaxLength(120);
            entity.Property(x => x.Result).HasMaxLength(10);
            entity.Property(x => x.Site).HasMaxLength(200);
            entity.Property(x => x.Event).HasMaxLength(200);
            entity.Property(x => x.Status).HasMaxLength(20);
            entity.Property(x => x.AnalysisJson).HasColumnType("jsonb");
            entity.Property(x => x.ErrorCode).HasMaxLength(80);
            entity.Property(x => x.Title).HasMaxLength(Sub2Api.TitleMaxLength);
            entity.Property(x => x.Summary).HasMaxLength(Sub2Api.SummaryMaxLength);
            entity.Property(x => x.Version).IsConcurrencyToken();
            entity.HasIndex(x => new { x.UserId, x.CreatedAt, x.Id });
            entity.HasIndex(x => new { x.UserId, x.RequestId }).IsUnique();
            entity.HasIndex(x => new { x.Status, x.CreatedAt, x.Id });
            entity.HasIndex(x => x.LeaseUntil).HasFilter("\"LeaseUntil\" IS NOT NULL");
        });
        model.Entity<ChessExplanation>(entity =>
        {
            entity.HasKey(x => new { x.GameId, x.Ply, x.Kind, x.Language });
            entity.HasOne<ChessGame>().WithMany().HasForeignKey(x => x.GameId).OnDelete(DeleteBehavior.Cascade);
            entity.Property(x => x.Kind).HasMaxLength(10);
            entity.Property(x => x.Language).HasMaxLength(5);
            entity.Property(x => x.Text).HasMaxLength(Sub2Api.MaxLength);
        });
        model.Entity<User>().HasIndex(x => x.TelegramId).IsUnique();
        model.Entity<User>().Property(x => x.Version).IsConcurrencyToken();
        model.Entity<User>().Property(x => x.InputMode).HasDefaultValue("ai");
        model.Entity<User>().Property(x => x.ChessUsername).HasMaxLength(UserService.ChessUsernameMaxLength);
        model.Entity<Category>().HasIndex(x => x.ConnectionId);
        model.Entity<Category>().HasOne<User>().WithMany().HasForeignKey(x => x.UserId);
        model.Entity<Category>().Property(x => x.Version).IsConcurrencyToken();
        model.Entity<Category>().Property(x => x.MonthlyLimit).HasPrecision(20, 4);
        model.Entity<Category>().ToTable(t => t.HasCheckConstraint("valid_category_limit",
            "(\"MonthlyLimit\" IS NULL AND \"LimitCurrency\" IS NULL) OR (\"MonthlyLimit\" IS NOT NULL AND \"MonthlyLimit\" > 0 AND \"LimitCurrency\" IS NOT NULL)"));
        model.Entity<Expense>(entity =>
        {
            entity.Property(x => x.Amount).HasPrecision(20, 4);
            entity.Property(x => x.Version).IsConcurrencyToken();
            entity.HasIndex(x => new { x.UserId, x.Date, x.Id });
            entity.HasOne<Category>().WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(t => t.HasCheckConstraint("positive_amount", "\"Amount\" > 0"));
        });
        model.Entity<Draft>().HasIndex(x => new { x.UserId, x.RequestId }).IsUnique();
        model.Entity<Draft>().HasOne<User>().WithMany().HasForeignKey(x => x.UserId);
        model.Entity<Draft>().Property(x => x.Amount).HasPrecision(20, 4);
        model.Entity<Draft>().Property(x => x.Version).IsConcurrencyToken();
        model.Entity<Conversation>().HasKey(x => x.UserId);
        model.Entity<Conversation>().HasOne<User>().WithMany().HasForeignKey(x => x.UserId);
        model.Entity<Conversation>().Property(x => x.Version).IsConcurrencyToken();
        model.Entity<Delivery>().HasIndex(x => new { x.Kind, x.DedupeKey }).IsUnique();
        model.Entity<Delivery>().HasIndex(x => new { x.Kind, x.CompletedAt, x.AvailableAt });
        model.Entity<DemoSeed>().HasKey(x => new { x.UserId, x.Period });
        model.Entity<DemoSeed>().HasOne<User>().WithMany().HasForeignKey(x => x.UserId);
        model.Entity<SavingsAccount>(entity =>
        {
            entity.HasOne<User>().WithMany().HasForeignKey(x => x.UserId);
            entity.HasIndex(x => new { x.ConnectionId, x.Deleted });
            entity.Property(x => x.Name).HasMaxLength(60);
            entity.Property(x => x.OriginalName).HasMaxLength(60);
            entity.Property(x => x.Icon).HasMaxLength(64);
            entity.Property(x => x.BalanceLimit).HasPrecision(20, 4);
            entity.Property(x => x.Deleted).HasDefaultValue(false);
            entity.Property(x => x.Version).HasDefaultValue(1).IsConcurrencyToken();
            entity.Property(x => x.Added).HasPrecision(28, 4);
            entity.Property(x => x.Spent).HasPrecision(28, 4);
            entity.ToTable(t =>
            {
                t.HasCheckConstraint("valid_savings_balance", "\"Added\" >= 0 AND \"Spent\" >= 0 AND \"Spent\" <= \"Added\"");
                t.HasCheckConstraint("positive_savings_limit", "\"BalanceLimit\" > 0");
            });
        });
        model.Entity<SavingsEntry>(entity =>
        {
            entity.Property(x => x.Amount).HasPrecision(20, 4);
            entity.Property(x => x.Description).HasMaxLength(500);
            entity.Property(x => x.Deleted).HasDefaultValue(false);
            entity.HasIndex(x => new { x.AccountId, x.Date, x.CreatedAt, x.Id });
            entity.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<SavingsAccount>().WithMany().HasForeignKey(x => x.AccountId).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(t =>
            {
                t.HasCheckConstraint("positive_savings_amount", "\"Amount\" > 0");
                t.HasCheckConstraint("valid_savings_kind", "\"Kind\" IN ('deposit', 'withdrawal', 'return')");
            });
        });
    }
}
