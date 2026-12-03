using System.Text.Json;

namespace ExpenseTracker.Api.Features.Tasks;

public sealed record TaskIconDto(string Id, string Uk, string En);
public sealed record TaskIconGroupDto(string Id, string Uk, string En, IReadOnlyList<TaskIconDto> Icons);
public sealed record TaskIconLibraryDto(IReadOnlyList<TaskIconGroupDto> Groups);

// Habit icons are Lucide names (ISC licence); the web app maps each id to its component.
public static class TaskIcons
{
    public static TaskIconLibraryDto Library { get; } = Load();
    private static readonly HashSet<string> Ids = Library.Groups.SelectMany(x => x.Icons).Select(x => x.Id).ToHashSet(StringComparer.Ordinal);

    private static TaskIconLibraryDto Load()
    {
        using var stream = typeof(TaskIcons).Assembly.GetManifestResourceStream("TaskIcons.json")
            ?? throw new InvalidOperationException("Task icon library is missing");
        return JsonSerializer.Deserialize<TaskIconLibraryDto>(stream, new JsonSerializerOptions(JsonSerializerDefaults.Web))
            ?? throw new InvalidOperationException("Task icon library is invalid");
    }

    public static bool Contains(string id) => Ids.Contains(id);
}
