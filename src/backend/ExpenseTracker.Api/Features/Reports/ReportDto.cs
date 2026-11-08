namespace ExpenseTracker.Api.Features.Reports;

public sealed record ReportRow(string Currency, Guid CategoryId, string Amount, int Count);
public sealed record ReportTotal(string Currency, string Amount, int Count);
public sealed record ReportDto(IReadOnlyList<ReportTotal> Totals, IReadOnlyList<ReportRow> Categories);
