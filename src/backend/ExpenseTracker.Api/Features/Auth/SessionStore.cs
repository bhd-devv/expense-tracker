using ExpenseTracker.Api.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;

namespace ExpenseTracker.Api.Features.Auth;

public sealed class SessionStore(IServiceScopeFactory scopes, IDataProtectionProvider protection, TimeProvider clock) : ITicketStore
{
    internal static readonly TimeSpan IdleTimeout = TimeSpan.FromDays(7);
    internal static readonly TimeSpan AbsoluteLifetime = TimeSpan.FromDays(60);
    private readonly IDataProtector protector = protection.CreateProtector("expense-tracker.sessions.v1");

    public async Task<string> StoreAsync(AuthenticationTicket ticket)
    {
        var key = Guid.NewGuid().ToString("N");
        await Save(key, ticket, true);
        return key;
    }

    public Task RenewAsync(string key, AuthenticationTicket ticket) => Save(key, ticket, false);

    private async Task Save(string key, AuthenticationTicket ticket, bool create)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<Database>();
        var session = create ? new Session { Id = key } : await db.Sessions.FindAsync(key);
        if (session is null) return;
        session.Ticket = protector.Protect(TicketSerializer.Default.Serialize(ticket));
        var issuedAt = ticket.Properties.IssuedUtc ?? clock.GetUtcNow();
        var ticketExpiry = ticket.Properties.ExpiresUtc ?? clock.GetUtcNow().AddHours(24);
        session.ExpiresAt = IdleExpiry(issuedAt, ticketExpiry);
        if (create) db.Sessions.Add(session);
        await db.SaveChangesAsync();
    }

    public async Task<AuthenticationTicket?> RetrieveAsync(string key)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<Database>();
        var session = await db.Sessions.AsNoTracking().SingleOrDefaultAsync(x => x.Id == key);
        var now = clock.GetUtcNow();
        if (session is null || session.ExpiresAt < now) return null;
        AuthenticationTicket? ticket;
        try { ticket = TicketSerializer.Default.Deserialize(protector.Unprotect(session.Ticket)); }
        catch (System.Security.Cryptography.CryptographicException) { return null; }
        if (ticket is null) return null;

        if (ticket.Properties.ExpiresUtc is not { } absoluteExpiry || absoluteExpiry <= now) return null;

        // The browser cookie lives until the absolute limit; each request extends the idle window in PostgreSQL.
        // Tickets issued before the shared lifetime may still carry a shorter sliding cookie expiry.
        var nextExpiry = IdleExpiry(now, absoluteExpiry);
        if (nextExpiry > session.ExpiresAt)
        {
            var updated = await db.Sessions.Where(x => x.Id == key && x.Ticket == session.Ticket && x.ExpiresAt >= now)
                .ExecuteUpdateAsync(set => set.SetProperty(x => x.ExpiresAt,
                    x => x.ExpiresAt < nextExpiry ? nextExpiry : x.ExpiresAt));
            if (updated != 1) return null;
        }
        return ticket;
    }

    private static DateTimeOffset IdleExpiry(DateTimeOffset activityAt, DateTimeOffset absoluteExpiry)
    {
        var idleExpiry = activityAt + IdleTimeout;
        return idleExpiry < absoluteExpiry ? idleExpiry : absoluteExpiry;
    }

    public async Task RemoveAsync(string key)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<Database>();
        await db.Sessions.Where(x => x.Id == key).ExecuteDeleteAsync();
    }
}
