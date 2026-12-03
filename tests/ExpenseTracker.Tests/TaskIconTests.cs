using ExpenseTracker.Api.Features.Tasks;
using Xunit;

namespace ExpenseTracker.Tests;

public sealed class TaskIconTests
{
    [Fact]
    public void TaskIconLibraryHasUniqueSafeIdsInBothLanguages()
    {
        var groups = TaskIcons.Library.Groups;
        var icons = groups.SelectMany(group => group.Icons).ToArray();
        Assert.NotEmpty(icons);
        Assert.Equal(icons.Length, icons.Select(icon => icon.Id).Distinct().Count());
        Assert.All(groups, group =>
        {
            Assert.False(string.IsNullOrWhiteSpace(group.Uk));
            Assert.False(string.IsNullOrWhiteSpace(group.En));
            Assert.NotEmpty(group.Icons);
        });
        Assert.All(icons, icon =>
        {
            Assert.Matches("^[a-z][a-z0-9-]{0,39}$", icon.Id);
            Assert.False(string.IsNullOrWhiteSpace(icon.Uk));
            Assert.False(string.IsNullOrWhiteSpace(icon.En));
            Assert.True(TaskIcons.Contains(icon.Id));
        });
        Assert.False(TaskIcons.Contains("<svg onload=alert(1)>"));
        Assert.False(TaskIcons.Contains("https://example.com/icon.svg"));
    }
}
