using System.Threading.Channels;
using MailKit.Net.Smtp;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.Pages.Mcp;
using SlideWorks.WebApi.Features.Playbooks.Mcp;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mail;

namespace SlideWorks.WebApi.Features.Sharing.Email;

// Sends the share emails (C8, D15) from an in-process queue, one notice at a time after the share has committed. For each
// address it skips one that has unsubscribed or already got EmailsPerRecipientPerDay emails in 24 hours from all sharers
// (counted from ShareEmailRow), and a notice from a sharer who is not approved or whose deck,
// playbook or page is gone. A send that fails is
// logged without the message and dropped: no retry, and the share is never touched. The queue is in memory, so a restart
// drops what is waiting; it is unbounded because only a committed share adds to it, and sharing is rate limited.
[RegisterSingleton(Concrete = true)]
[RegisterSingleton(For = typeof(IHostedService), Factory = typeof(Seam))]
public sealed class ShareEmailWorker(
    IServiceScopeFactory scopes,
    IMailSender sender,
    SharingLimits limits,
    TimeProvider clock,
    ILogger<ShareEmailWorker> logger) : IHostedService, IDisposable
{
    private static readonly TimeSpan DAY = TimeSpan.FromHours(24);

    private readonly Channel<ShareNotice> _queue = Channel.CreateUnbounded<ShareNotice>(new UnboundedChannelOptions { SingleReader = true });
    private readonly CancellationTokenSource _stopping = new();
    private Task _loop = Task.CompletedTask;
    private int _disposed;

    public void Enqueue(ShareNotice notice)
    {
        if (notice.Added.Count > 0 && !_queue.Writer.TryWrite(notice))
        {
            logger.LogWarning("Share email for {Kind} {ItemId} dropped: the queue has stopped", notice.Kind, notice.ItemId);
        }
    }

    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (Volatile.Read(ref _disposed) == 0)
        {
            var stopping = _stopping.Token;
            _loop = Task.Run(() => RunAsync(stopping), CancellationToken.None);
        }
        return Task.CompletedTask;
    }

    // Safe to call twice, and after Dispose: the host stops its services and then disposes them, but a container that
    // disposes first (or a second stop) must not fail the shutdown.
    public async Task StopAsync(CancellationToken cancellationToken)
    {
        _queue.Writer.TryComplete();
        if (Volatile.Read(ref _disposed) == 0)
        {
            try
            {
                await _stopping.CancelAsync();
            }
            catch (ObjectDisposedException)
            {
                // Disposed between the check and the cancel: the loop was already cancelled by Dispose.
            }
        }
        await _loop;
    }

    // Cancels the loop before releasing the source, so a Dispose that runs before StopAsync still ends it. Safe to call twice.
    public void Dispose()
    {
        if (Interlocked.Exchange(ref _disposed, 1) == 0)
        {
            _stopping.Cancel();
            _stopping.Dispose();
        }
    }

    private async Task RunAsync(CancellationToken stopping)
    {
        try
        {
            await foreach (var notice in _queue.Reader.ReadAllAsync(stopping))
            {
                try
                {
                    await SendNoticeAsync(notice, stopping);
                }
#pragma warning disable S6667 // D15: the exception text can hold the recipient address, so it is deliberately never logged
                catch (Exception ex) when (ex is not OperationCanceledException || !stopping.IsCancellationRequested)
                {
                    logger.LogError("Share emails for {Kind} {ItemId} failed and were dropped ({ExceptionType})", notice.Kind, notice.ItemId, ex.GetType().Name);
                }
#pragma warning restore S6667
            }
        }
        catch (OperationCanceledException) when (stopping.IsCancellationRequested)
        {
            // Stopping: what is still queued is dropped with the process.
        }
    }

    private async Task SendNoticeAsync(ShareNotice notice, CancellationToken stopping)
    {
        await using var scope = scopes.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var db = services.GetRequiredService<AppDbContext>();
        var sharer = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == notice.SharerId, stopping);
        var item = await ReadItemAsync(db, services.GetRequiredService<IPublicUrls>(), notice, stopping);
        if (sharer is not { Access: UserAccess.Approved } || item == null)
        {
            logger.LogWarning("Share email for {Kind} {ItemId} skipped: the sharer is not approved or it is gone", notice.Kind, notice.ItemId);
            return;
        }
        var suppressions = services.GetRequiredService<IEmailSuppressions>();
        var links = services.GetRequiredService<IUnsubscribeLinks>();
        foreach (var recipient in notice.Added.Select(ViewerEmails.Normalize).Distinct(StringComparer.Ordinal))
        {
            if (await suppressions.ContainsAsync(recipient))
            {
                continue;
            }
            var since = clock.GetUtcNow() - DAY;
            if (await db.ShareEmails.CountAsync(r => r.RecipientEmail == recipient && r.SentAt >= since, stopping) >= limits.EmailsPerRecipientPerDay)
            {
                continue;
            }
            var message = ShareEmailTemplate.Build(recipient, sharer.Name, sharer.Email, item.Title, item.Url, links.For(recipient), notice.Kind);
            try
            {
                await sender.SendAsync(message, stopping);
                db.ShareEmails.Add(new ShareEmailRow { Id = Guid.NewGuid(), RecipientEmail = recipient, SharerId = sharer.Id, ItemId = notice.ItemId, Kind = notice.Kind, SentAt = clock.GetUtcNow() });
                await db.SaveChangesAsync(stopping);
            }
#pragma warning disable S6667 // D15: the exception text can hold the recipient address, so it is deliberately never logged
            catch (SmtpCommandException ex)
            {
                // D15: logged and dropped, no retry. Never the exception or its message: MailKit puts the address in them.
                logger.LogWarning("Share email for {Kind} {ItemId} was not sent: {ErrorCode} {StatusCode}", notice.Kind, notice.ItemId, ex.ErrorCode, (int)ex.StatusCode);
                db.ChangeTracker.Clear();
            }
#pragma warning restore S6667
#pragma warning disable S6667 // D15: as above
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning("Share email for {Kind} {ItemId} was not sent: {ExceptionType}", notice.Kind, notice.ItemId, ex.GetType().Name);
                db.ChangeTracker.Clear();
            }
#pragma warning restore S6667
        }
    }

    // The title and address of what was shared, or null when it has been deleted.
    private static async Task<SharedItem?> ReadItemAsync(AppDbContext db, IPublicUrls urls, ShareNotice notice, CancellationToken stopping)
    {
        var id = notice.ItemId;
        switch (notice.Kind)
        {
            case ShareKind.Deck:
                var deck = await db.Decks.AsNoTracking().SingleOrDefaultAsync(d => d.Id == id, stopping);
                return deck == null ? null : new SharedItem(deck.Title, urls.Deck(deck.Id, deck.Slug));
            case ShareKind.Playbook:
                var playbook = await db.Playbooks.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id && p.DeletedAt == null, stopping);
                return playbook == null ? null : new SharedItem(playbook.Name, PlaybookUrls.Editor(urls, playbook.Id));
            case ShareKind.Page:
                var page = await db.Pages.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id && p.DeletedAt == null, stopping);
                return page == null ? null : new SharedItem(page.Name, PageUrls.Editor(urls, page.Id));
            default:
                throw new ArgumentOutOfRangeException(nameof(notice), notice.Kind, null);
        }
    }

    private sealed record SharedItem(string Title, string Url);

    // Resolves the hosted service to the app's one worker, so the queue the notifier fills is the queue the loop reads.
    public sealed class Seam : IComponentFactory<IHostedService>
    {
        public IHostedService Build(IComponentResolver c) => c.Resolve<ShareEmailWorker>();
    }
}
