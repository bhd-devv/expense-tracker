namespace ExpenseTracker.Api.Features.Planner;

public sealed class PlannerItem
{
    public Guid UserId { get; set; }
    public Guid Id { get; set; }
    public string Title { get; set; } = "";
    public string Notes { get; set; } = "";
    public string Priority { get; set; } = "normal";
    public DateTimeOffset? DueAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }
    public bool Notify { get; set; }
    public bool Deleted { get; set; }
    public int Version { get; set; } = 1;
    public Guid? NoticeAttempt { get; set; }
    public DateTimeOffset? NoticeAfter { get; set; }
    public string? NoticeState { get; set; }
}
