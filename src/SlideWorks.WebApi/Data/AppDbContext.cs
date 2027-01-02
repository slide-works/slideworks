using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using SlideWorks.Core.OpenResponses;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.Core.Qa;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.DeckFiles.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Decks.Folders;
using SlideWorks.WebApi.Features.DeviceSessions.Data;
using SlideWorks.WebApi.Features.Feedback;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.LiveSpeech.Data;
using SlideWorks.WebApi.Features.OAuth;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Qa.Data;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Features.Translations.Data;
using SlideWorks.WebApi.Features.Settings.Data;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Email;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Pages.Data;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Templates.Data;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Data;
using ShipLean.Backups;

namespace SlideWorks.WebApi.Data;

// The model every feature uses. The provider's own context (SqliteAppDbContext, PostgresAppDbContext) owns what differs:
// column types for times, boolean SQL in filters and checks, and its migrations. ScaleOutSetup resolves this type to the
// one SLIDEWORKS_DB_CONNECTION selects.
public abstract class AppDbContext(DbContextOptions options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();

    public DbSet<Deck> Decks => Set<Deck>();

    public DbSet<Slide> Slides => Set<Slide>();

    public DbSet<ActivityEntryRow> ActivityEntries => Set<ActivityEntryRow>();

    public DbSet<DeckViewer> DeckViewers => Set<DeckViewer>();

    public DbSet<DeckImage> DeckImages => Set<DeckImage>();

    public DbSet<ShareRecipientRow> ShareRecipients => Set<ShareRecipientRow>();

    public DbSet<ShareEmailRow> ShareEmails => Set<ShareEmailRow>();

    public DbSet<EmailSuppression> EmailSuppressions => Set<EmailSuppression>();

    public DbSet<OAuthClientRow> OAuthClients => Set<OAuthClientRow>();

    public DbSet<OAuthRequestRow> OAuthRequests => Set<OAuthRequestRow>();

    public DbSet<OAuthCodeRow> OAuthCodes => Set<OAuthCodeRow>();

    public DbSet<AgentTokenRow> AgentTokens => Set<AgentTokenRow>();

    public DbSet<AudienceSession> AudienceSessions => Set<AudienceSession>();

    public DbSet<AudienceJoin> AudienceJoins => Set<AudienceJoin>();

    public DbSet<Poll> Polls => Set<Poll>();

    public DbSet<PollRound> PollRounds => Set<PollRound>();

    public DbSet<QuizRun> QuizRuns => Set<QuizRun>();

    public DbSet<QuizPlayer> QuizPlayers => Set<QuizPlayer>();

    public DbSet<PollAnswer> PollAnswers => Set<PollAnswer>();

    public DbSet<PollOption> PollOptions => Set<PollOption>();

    public DbSet<QuickPoll> QuickPolls => Set<QuickPoll>();

    public DbSet<Question> Questions => Set<Question>();

    public DbSet<QuestionTranslation> QuestionTranslations => Set<QuestionTranslation>();

    public DbSet<QaSettingsRow> QaSettingsRows => Set<QaSettingsRow>();

    public DbSet<DeckTranslationSettingsRow> DeckTranslationSettings => Set<DeckTranslationSettingsRow>();

    public DbSet<QaSlideSwitchRow> QaSlideSwitchRows => Set<QaSlideSwitchRow>();

    public DbSet<ReactionTotal> ReactionTotals => Set<ReactionTotal>();

    public DbSet<ReactionGuest> ReactionGuests => Set<ReactionGuest>();

    public DbSet<TemplateRecord> Templates => Set<TemplateRecord>();

    public DbSet<TemplateVersion> TemplateVersions => Set<TemplateVersion>();

    public DbSet<TemplateAsset> TemplateAssets => Set<TemplateAsset>();

    public DbSet<TemplateViewer> TemplateViewers => Set<TemplateViewer>();

    public DbSet<TemplateUpload> TemplateUploads => Set<TemplateUpload>();

    public DbSet<PlaybookRecord> Playbooks => Set<PlaybookRecord>();

    public DbSet<PlaybookViewer> PlaybookViewers => Set<PlaybookViewer>();

    public DbSet<PageRecord> Pages => Set<PageRecord>();

    public DbSet<PlaybookPartRecord> PlaybookParts => Set<PlaybookPartRecord>();

    public DbSet<PageFileRecord> PageFiles => Set<PageFileRecord>();

    public DbSet<PageFileUpload> PageFileUploads => Set<PageFileUpload>();

    public DbSet<PageFileDownload> PageFileDownloads => Set<PageFileDownload>();

    public DbSet<DeckFile> DeckFiles => Set<DeckFile>();

    public DbSet<DeckFileVersion> DeckFileVersions => Set<DeckFileVersion>();

    public DbSet<DeckFileSlide> DeckFileSlides => Set<DeckFileSlide>();

    public DbSet<DeckFileUpload> DeckFileUploads => Set<DeckFileUpload>();

    public DbSet<DeckFileDownload> DeckFileDownloads => Set<DeckFileDownload>();

    public DbSet<DeckFileHandout> DeckFileHandouts => Set<DeckFileHandout>();

    public DbSet<DeckFileGuestLink> DeckFileGuestLinks => Set<DeckFileGuestLink>();

    public DbSet<PlaybookVisibilityChange> PlaybookVisibilityChanges => Set<PlaybookVisibilityChange>();
    public DbSet<OpenResponse> OpenResponses => Set<OpenResponse>();
    public DbSet<OpenRound> OpenRounds => Set<OpenRound>();
    public DbSet<OpenEntry> OpenEntries => Set<OpenEntry>();

    public DbSet<DeviceSession> DeviceSessions => Set<DeviceSession>();

    public DbSet<DeviceSignInCode> DeviceSignInCodes => Set<DeviceSignInCode>();

    public DbSet<TranslationEngineSettingsRow> TranslationEngineSettings => Set<TranslationEngineSettingsRow>();

    public DbSet<ServerSettingRow> ServerSettings => Set<ServerSettingRow>();

    public DbSet<TranslationDebugSettingsRow> TranslationDebugSettings => Set<TranslationDebugSettingsRow>();

    public DbSet<TranslationPairOverrideRow> TranslationPairOverrides => Set<TranslationPairOverrideRow>();

    public DbSet<TranslationHostedModelRow> TranslationHostedModels => Set<TranslationHostedModelRow>();

    public DbSet<SpeechModelRow> SpeechModels => Set<SpeechModelRow>();

    public DbSet<CaptionLineRow> CaptionLines => Set<CaptionLineRow>();

    public DbSet<CaptionDeliveryRow> CaptionDeliveries => Set<CaptionDeliveryRow>();

    public DbSet<DeckCorrectionRow> DeckCorrections => Set<DeckCorrectionRow>();

    public DbSet<DevicePairingCodeRow> DevicePairingCodes => Set<DevicePairingCodeRow>();

    public DbSet<DirectoryGroup> DirectoryGroups => Set<DirectoryGroup>();

    public DbSet<DirectoryGroupMember> DirectoryGroupMembers => Set<DirectoryGroupMember>();

    public DbSet<DeckGroupGrant> DeckGroupGrants => Set<DeckGroupGrant>();

    public DbSet<PlaybookGroupGrant> PlaybookGroupGrants => Set<PlaybookGroupGrant>();

    public DbSet<PageGroupGrant> PageGroupGrants => Set<PageGroupGrant>();

    public DbSet<PlaybookPersonGrant> PlaybookPersonGrants => Set<PlaybookPersonGrant>();

    public DbSet<PagePersonGrant> PagePersonGrants => Set<PagePersonGrant>();

    public DbSet<DirectorySyncRun> DirectorySyncRuns => Set<DirectorySyncRun>();

    public DbSet<BackupSettingsRow> BackupSettings => Set<BackupSettingsRow>();

    public DbSet<BackupRunRow> BackupRuns => Set<BackupRunRow>();

    public DbSet<DeckFolder> DeckFolders => Set<DeckFolder>();

    public DbSet<DeckPlacement> DeckPlacements => Set<DeckPlacement>();

    // SW-2070: backs the real EF-backed IFeedbackReader/IFeedbackCommands (SW-2082).
    public DbSet<FeedbackComment> FeedbackComments => Set<FeedbackComment>();

    // The SQL spelling of a boolean in a filter or check: SQLite stores 0 and 1, Postgres has TRUE and FALSE.
    protected abstract string BoolSql(bool value);

    // The SQL function behind FoldCase.
    protected abstract string FoldCaseSql { get; }

    // Lower-cases any letter, for a search that ignores case. Only callable inside a query.
    public static string FoldCase(string value) => throw new NotSupportedException("FoldCase only runs in a query.");

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDbFunction(typeof(AppDbContext).GetMethod(nameof(FoldCase), [typeof(string)])!).HasName(FoldCaseSql).IsBuiltIn();

        modelBuilder.Entity<User>(user =>
        {
            user.HasIndex(u => u.Email).IsUnique();
            user.HasIndex(u => u.GoogleSubject).IsUnique();
            user.Property(u => u.Access).HasConversion<string>();
        });

        modelBuilder.Entity<Deck>(deck =>
        {
            deck.HasQueryFilter(d => d.DeletedAt == null);
            deck.Property(d => d.Id).HasMaxLength(12);
            deck.Property(d => d.Sharing).HasConversion<string>();
            deck.HasOne<User>().WithMany().HasForeignKey(d => d.OwnerId).OnDelete(DeleteBehavior.Restrict);
            deck.HasIndex(d => d.OwnerId);
            deck.Property(d => d.JoinCode).HasMaxLength(6);
            deck.HasIndex(d => d.JoinCode).IsUnique();
            // No foreign key on either: adding one makes SQLite rebuild Decks, which most tables point at.
            deck.Property(d => d.ParentId).HasMaxLength(DeckIds.LENGTH);
            deck.HasIndex(d => d.ParentId);
            deck.Property(d => d.DeletedWithId).HasMaxLength(DeckIds.LENGTH);
            deck.HasIndex(d => d.DeletedWithId);
        });

        modelBuilder.Entity<Slide>(slide =>
        {
            slide.HasOne<Deck>().WithMany().HasForeignKey(s => s.DeckId);
            slide.HasIndex(s => new { s.DeckId, s.Position });
        });

        modelBuilder.Entity<ActivityEntryRow>(entry =>
        {
            entry.HasOne<Deck>().WithMany().HasForeignKey(e => e.DeckId);
            entry.HasIndex(e => new { e.DeckId, e.At });
        });

        modelBuilder.Entity<DeckViewer>(viewer =>
        {
            viewer.HasKey(v => new { v.DeckId, v.Email });
            viewer.HasOne<Deck>().WithMany().HasForeignKey(v => v.DeckId);
        });

        modelBuilder.Entity<ShareRecipientRow>(row => row.HasIndex(r => new { r.SharerId, r.AddedAt }));

        modelBuilder.Entity<ShareEmailRow>(row =>
        {
            row.HasIndex(r => new { r.RecipientEmail, r.SentAt });
            // The default is in the model so the rows from before playbooks and pages could be shared read as decks.
            row.Property(r => r.Kind).HasConversion<string>().HasMaxLength(16).HasDefaultValue(ShareKind.Deck);
        });

        modelBuilder.Entity<EmailSuppression>(row => row.HasKey(s => s.Email));

        modelBuilder.Entity<DeckImage>(image =>
        {
            image.Property(i => i.Id).HasMaxLength(14);
            image.HasOne<Deck>().WithMany().HasForeignKey(i => i.DeckId);
            image.HasIndex(i => i.DeckId);
            image.HasIndex(i => i.UploadTokenHash).IsUnique();
        });

        // Deleting a deck cascades to its sessions, and a session to its joins, as it does for slides and activity.
        modelBuilder.Entity<AudienceSession>(session =>
        {
            session.HasOne<Deck>().WithMany().HasForeignKey(s => s.DeckId);
            session.HasIndex(s => new { s.DeckId, s.StartedAt });
            // At most one open session per deck, so a double-clicked Go live cannot open two.
            session.HasIndex(s => s.DeckId).IsUnique().HasFilter("\"EndedAt\" IS NULL").HasDatabaseName("IX_AudienceSessions_DeckId_Open");
        });

        modelBuilder.Entity<AudienceJoin>(join =>
        {
            join.HasKey(j => new { j.SessionId, j.GuestId });
            join.HasOne<AudienceSession>().WithMany().HasForeignKey(j => j.SessionId);
        });

        ConfigurePolls(modelBuilder);
        ConfigureQuickPolls(modelBuilder);
        ConfigureQuiz(modelBuilder);

        ConfigureQa(modelBuilder);

        ConfigureTemplates(modelBuilder);
        ConfigurePlaybooks(modelBuilder);
        ConfigurePageFiles(modelBuilder);
        ConfigureDeckFiles(modelBuilder);
        ConfigureOpenResponses(modelBuilder);
        ConfigureTeamDirectory(modelBuilder);
        ConfigureDeckFolders(modelBuilder);

        modelBuilder.Entity<OAuthClientRow>(client => client.HasKey(c => c.ClientId));

        modelBuilder.Entity<OAuthRequestRow>(request => request.HasKey(r => r.Id));

        modelBuilder.Entity<OAuthCodeRow>(code => code.HasKey(c => c.CodeHash));

        modelBuilder.Entity<AgentTokenRow>(token =>
        {
            token.Property(t => t.Kind).HasConversion<string>();
            token.HasIndex(t => t.TokenHash).IsUnique();
            token.HasIndex(t => t.FamilyId);
        });

        modelBuilder.ApplyConfiguration(new DeviceSessionConfiguration());
        modelBuilder.ApplyConfiguration(new DeviceSignInCodeConfiguration());

        ConfigureTranslationEngine(modelBuilder);
        ConfigureServerSettings(modelBuilder);
        ConfigureLiveSpeech(modelBuilder);
    }

    // SW-6's poll tables (V1, V2), made general by SW-9 (Q2): a poll is a slide's poll, the deck's one Q&A poll or a quick poll's (SW-619), and a
    // session has at most one unclosed round of each kind. Kind is stored by name ('Slide', 'Qa', 'Quick', and on a round also 'Quiz',
    // SW-11); a check constraint ties it to SlideId on both the poll and the round. Nothing cascades from a deck, a slide or a session to a poll, a round,
    // an option or an answer: slides are soft-deleted and keep their poll, rounds and answers, and app code removes none
    // of them.
    private static void ConfigurePolls(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Poll>(poll =>
        {
            poll.HasKey(p => p.Id);
            poll.HasOne<Slide>().WithOne().HasForeignKey<Poll>(p => p.SlideId).OnDelete(DeleteBehavior.Restrict);
            poll.HasIndex(p => p.SlideId).IsUnique().HasFilter("\"SlideId\" IS NOT NULL");
            poll.HasOne<Deck>().WithMany().HasForeignKey(p => p.DeckId).OnDelete(DeleteBehavior.Restrict);
            poll.HasIndex(p => p.DeckId, "IX_Polls_DeckId");
            // At most one Q&A poll per deck.
            poll.HasIndex(p => p.DeckId).IsUnique().HasFilter("\"Kind\" = 'Qa'").HasDatabaseName("IX_Polls_DeckId_Qa");
            poll.Property(p => p.Kind).HasConversion<string>();
            poll.Property(p => p.Pick).HasConversion<string>();
            poll.Property(p => p.Results).HasConversion<string>();
            poll.Property(p => p.Opens).HasConversion<string>();
            poll.Property(p => p.Privacy).HasConversion<string>();
            poll.Property(p => p.Answers).HasConversion<string>().HasDefaultValue(PollAnswersForm.Choice);
            poll.ToTable(table => table.HasCheckConstraint(
                "CK_Polls_Kind_SlideId", "(\"Kind\" = 'Slide' AND \"SlideId\" IS NOT NULL) OR (\"Kind\" IN ('Qa', 'Quick') AND \"SlideId\" IS NULL)"));
        });

        modelBuilder.Entity<PollRound>(round =>
        {
            round.HasOne<Poll>().WithMany().HasForeignKey(r => r.PollId).OnDelete(DeleteBehavior.Restrict);
            round.HasOne<Slide>().WithMany().HasForeignKey(r => r.SlideId).OnDelete(DeleteBehavior.Restrict);
            round.HasOne<AudienceSession>().WithMany().HasForeignKey(r => r.SessionId).OnDelete(DeleteBehavior.Restrict);
            // Number is unique per poll, session and kind (SW-11 C5): a slide that was a quiz and then a poll starts its poll
            // rounds at 1. Kind stands last and the name is the one from before, which QaRounds and a test match on.
            round.HasIndex(r => new { r.PollId, r.SessionId, r.Number, r.Kind }).IsUnique().HasDatabaseName("IX_PollRounds_PollId_SessionId_Number");
            round.HasOne<QuizRun>().WithMany().HasForeignKey(r => r.QuizRunId).OnDelete(DeleteBehavior.Restrict);
            // At most one round per session and kind without ClosedAt (draft or open, D12; SW-9 Q2), so two opens can never
            // both land, and a slide round and a Q&A round can be open side by side.
            round.HasIndex(r => new { r.SessionId, r.Kind }).IsUnique().HasFilter("\"ClosedAt\" IS NULL").HasDatabaseName("IX_PollRounds_SessionId_Kind_Open");
            round.Property(r => r.Kind).HasConversion<string>();
            round.Property(r => r.Final).HasConversion(
                final => final == null ? null : JsonSerializer.Serialize(final, JsonSerializerOptions.Web),
                json => json == null ? null : JsonSerializer.Deserialize<PollFinal>(json, JsonSerializerOptions.Web));
            round.ToTable(table => table.HasCheckConstraint(
                "CK_PollRounds_Kind_SlideId", "(\"Kind\" IN ('Slide', 'Quiz') AND \"SlideId\" IS NOT NULL) OR (\"Kind\" IN ('Qa', 'Quick') AND \"SlideId\" IS NULL)"));
        });

        modelBuilder.Entity<PollOption>(option =>
        {
            option.HasKey(o => new { o.RoundId, o.Position });
            option.HasOne<PollRound>().WithMany().HasForeignKey(o => o.RoundId).OnDelete(DeleteBehavior.Restrict);
            option.Property(o => o.Text).HasMaxLength(PollOption.TEXT_MAX);
            // SQLite ignores a column's length, so the limit is a check.
            option.ToTable(table => table.HasCheckConstraint("CK_PollOptions_Text_Length", $"length(\"Text\") <= {PollOption.TEXT_MAX}"));
        });

        modelBuilder.Entity<PollAnswer>(answer =>
        {
            answer.HasKey(a => new { a.RoundId, a.GuestId });
            answer.HasOne<PollRound>().WithMany().HasForeignKey(a => a.RoundId).OnDelete(DeleteBehavior.Restrict);
            answer.Property(a => a.Text).HasMaxLength(OpenAnswers.MAX_TEXT);
            answer.ToTable(table => table.HasCheckConstraint(
                "CK_PollAnswers_Text_Length", $"\"Text\" IS NULL OR length(\"Text\") <= {OpenAnswers.MAX_TEXT}"));
        });
    }

    // SW-619's quick polls (C1): a question the presenter asked mid-talk. It belongs to the live session and remembers
    // the slide it was asked on. A session has at most one row without DismissedAt. Nothing cascades and no row is removed.
    private static void ConfigureQuickPolls(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<QuickPoll>(quick =>
        {
            quick.HasKey(q => q.Id);
            quick.HasOne<Poll>().WithMany().HasForeignKey(q => q.PollId).OnDelete(DeleteBehavior.Restrict);
            quick.HasOne<Deck>().WithMany().HasForeignKey(q => q.DeckId).OnDelete(DeleteBehavior.Restrict);
            quick.HasOne<AudienceSession>().WithMany().HasForeignKey(q => q.SessionId).OnDelete(DeleteBehavior.Restrict);
            quick.HasOne<Slide>().WithMany().HasForeignKey(q => q.AskedOnSlideId).OnDelete(DeleteBehavior.Restrict);
            quick.HasOne<Slide>().WithMany().HasForeignKey(q => q.SavedSlideId).OnDelete(DeleteBehavior.Restrict);
            // Two indexes on SessionId: the foreign key's, over every row, and the one current poll.
            quick.HasIndex(q => q.SessionId, "IX_QuickPolls_SessionId");
            quick.HasIndex(q => q.SessionId).IsUnique().HasFilter("\"DismissedAt\" IS NULL").HasDatabaseName("IX_QuickPolls_SessionId_Current");
            quick.Property(q => q.Preset).HasConversion<string>();
        });
    }

    // SW-11's rows (C5): a run of a quiz slide in a session, and a guest's name in it, unique by guest and by name key so
    // two guests who make one name at once leave one row. A run's rounds are PollRounds. Nothing cascades and no row is
    // removed.
    private static void ConfigureQuiz(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<QuizRun>(run =>
        {
            run.HasOne<Slide>().WithMany().HasForeignKey(r => r.SlideId).OnDelete(DeleteBehavior.Restrict);
            run.HasOne<AudienceSession>().WithMany().HasForeignKey(r => r.SessionId).OnDelete(DeleteBehavior.Restrict);
            run.HasIndex(r => new { r.SlideId, r.SessionId, r.Number }).IsUnique();
            run.Property(r => r.Scoring).HasConversion<string>();
            run.ToTable(table => table.HasCheckConstraint("CK_QuizRuns_Scoring", OneOf<QuizScoringMode>("Scoring")));
        });

        modelBuilder.Entity<QuizPlayer>(player =>
        {
            player.HasOne<AudienceSession>().WithMany().HasForeignKey(p => p.SessionId).OnDelete(DeleteBehavior.Restrict);
            player.HasIndex(p => new { p.SessionId, p.GuestId }).IsUnique();
            player.HasIndex(p => new { p.SessionId, p.NameKey }).IsUnique();
        });
    }

    // SW-9's own rows (Q2): a question per Q&A option, a deck's settings, a slide's switch, and the reaction totals and who
    // reacted. Enums are stored by name, and a check holds each to its enum's names, since a row EF can't read back would
    // break the read of every row beside it. SQLite ignores a column's length, so the limits are checks. Every foreign key is
    // Restrict: nothing cascades from a deck, a slide, a session or an option, and app code removes none of these rows.
    private void ConfigureQa(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Question>(question =>
        {
            question.HasKey(q => new { q.RoundId, q.Position });
            // One question per option, at the option's key.
            question.HasOne<PollOption>().WithOne().HasForeignKey<Question>(q => new { q.RoundId, q.Position }).OnDelete(DeleteBehavior.Restrict);
            // At most one question per round on screen.
            question.HasIndex(q => q.RoundId).IsUnique().HasFilter($"\"OnScreen\" = {BoolSql(true)}").HasDatabaseName("IX_Questions_RoundId_OnScreen");
            question.Property(q => q.State).HasConversion<string>();
            question.Property(q => q.Name).HasMaxLength(QuestionText.MAX_NAME);
            question.ToTable(table =>
            {
                table.HasCheckConstraint("CK_Questions_Name_Length", $"\"Name\" IS NULL OR length(\"Name\") <= {QuestionText.MAX_NAME}");
                table.HasCheckConstraint("CK_Questions_State", OneOf<QuestionState>("State"));
                // Only an open question that isn't hidden can be on screen.
                table.HasCheckConstraint("CK_Questions_OnScreen", $"\"OnScreen\" = {BoolSql(false)} OR (\"State\" = '{nameof(QuestionState.Open)}' AND \"HiddenAt\" IS NULL)");
            });
        });

        modelBuilder.Entity<QuestionTranslation>(translation =>
        {
            translation.HasKey(t => new { t.RoundId, t.Position, t.Language });
            translation.HasOne<Question>().WithMany().HasForeignKey(t => new { t.RoundId, t.Position }).OnDelete(DeleteBehavior.Restrict);
            translation.Property(t => t.Outcome).HasConversion<string>();
            translation.ToTable(table =>
            {
                table.HasCheckConstraint("CK_QuestionTranslations_Outcome", OneOf<QuestionTranslationOutcome>("Outcome"));
                // A translated row has its text; a failed one has none.
                table.HasCheckConstraint(
                    "CK_QuestionTranslations_Text",
                    $"(\"Outcome\" = '{nameof(QuestionTranslationOutcome.Translated)}' AND \"Text\" IS NOT NULL) OR (\"Outcome\" <> '{nameof(QuestionTranslationOutcome.Translated)}' AND \"Text\" IS NULL)");
            });
        });

        modelBuilder.Entity<QaSettingsRow>(settings =>
        {
            settings.HasKey(s => s.DeckId);
            settings.HasOne<Deck>().WithOne().HasForeignKey<QaSettingsRow>(s => s.DeckId).OnDelete(DeleteBehavior.Restrict);
            settings.Property(s => s.Questions).HasConversion<string>();
            settings.Property(s => s.ShowOn).HasConversion<string>();
            settings.ToTable(table =>
            {
                table.HasCheckConstraint("CK_QaSettingsRows_Questions", OneOf<QaQuestions>("Questions"));
                table.HasCheckConstraint("CK_QaSettingsRows_ShowOn", OneOf<QaShowOn>("ShowOn"));
            });
        });

        modelBuilder.Entity<DeckTranslationSettingsRow>(settings =>
        {
            settings.HasKey(s => s.DeckId);
            settings.HasOne<Deck>().WithOne().HasForeignKey<DeckTranslationSettingsRow>(s => s.DeckId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<QaSlideSwitchRow>(slideSwitch =>
        {
            slideSwitch.HasKey(s => s.SlideId);
            slideSwitch.HasOne<Slide>().WithOne().HasForeignKey<QaSlideSwitchRow>(s => s.SlideId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<ReactionTotal>(total =>
        {
            total.HasKey(t => new { t.SessionId, t.SlideId, t.Emoji });
            total.HasOne<AudienceSession>().WithMany().HasForeignKey(t => t.SessionId).OnDelete(DeleteBehavior.Restrict);
            total.HasOne<Slide>().WithMany().HasForeignKey(t => t.SlideId).OnDelete(DeleteBehavior.Restrict);
            total.Property(t => t.Emoji).HasConversion<string>();
            total.ToTable(table =>
            {
                table.HasCheckConstraint("CK_ReactionTotals_Count", "\"Count\" >= 0");
                table.HasCheckConstraint("CK_ReactionTotals_Emoji", OneOf<ReactionEmoji>("Emoji"));
            });
        });

        modelBuilder.Entity<ReactionGuest>(guest =>
        {
            guest.HasKey(g => new { g.SessionId, g.GuestId });
            guest.HasOne<AudienceSession>().WithMany().HasForeignKey(g => g.SessionId).OnDelete(DeleteBehavior.Restrict);
        });
    }

    // SW-50's template rows (T1): a template, its versions (0 is the draft), its files, its named viewers and its pending
    // uploads. Access is stored by name, as a deck's Sharing is; a file's kind is stored as its camelCase name. SQLite
    // ignores a column's length, so the limits are checks. Every foreign key is Restrict: a template is archived, never
    // deleted, and app code removes its rows itself where it removes any.
    private static void ConfigureTemplates(ModelBuilder modelBuilder)
    {
        var kind = new ValueConverter<TemplateAssetKind, string>(
            value => JsonNamingPolicy.CamelCase.ConvertName(value.ToString()),
            name => Enum.Parse<TemplateAssetKind>(name, ignoreCase: true));
        var kinds = string.Join(", ", Enum.GetNames<TemplateAssetKind>().Select(name => $"'{JsonNamingPolicy.CamelCase.ConvertName(name)}'"));

        modelBuilder.Entity<TemplateRecord>(template =>
        {
            template.ToTable(table =>
            {
                table.HasCheckConstraint("CK_Templates_Name_Length", $"length(\"Name\") <= {TemplateRecord.NAME_MAX}");
                table.HasCheckConstraint("CK_Templates_Access", OneOf<DeckSharing>("Access"));
            });
            template.Property(t => t.Id).HasMaxLength(TemplateRecord.ID_PREFIX.Length + DeckIds.LENGTH);
            template.Property(t => t.Name).HasMaxLength(TemplateRecord.NAME_MAX);
            template.Property(t => t.Access).HasConversion<string>();
            template.HasOne<User>().WithMany().HasForeignKey(t => t.OwnerId).OnDelete(DeleteBehavior.Restrict);
            template.HasIndex(t => t.OwnerId);
        });

        modelBuilder.Entity<TemplateVersion>(version =>
        {
            version.HasKey(v => new { v.TemplateId, v.Version });
            version.HasOne<TemplateRecord>().WithMany().HasForeignKey(v => v.TemplateId).OnDelete(DeleteBehavior.Restrict);
            version.ToTable(table => table.HasCheckConstraint("CK_TemplateVersions_Version", "\"Version\" >= 0"));
        });

        modelBuilder.Entity<TemplateAsset>(asset =>
        {
            asset.HasKey(a => new { a.TemplateId, a.Id });
            asset.HasOne<TemplateRecord>().WithMany().HasForeignKey(a => a.TemplateId).OnDelete(DeleteBehavior.Restrict);
            asset.Property(a => a.Id).HasMaxLength(TemplateAsset.ID_LENGTH);
            asset.Property(a => a.Kind).HasConversion(kind);
            asset.Property(a => a.FileName).HasMaxLength(TemplateAsset.FILE_NAME_MAX);
            asset.ToTable(table =>
            {
                table.HasCheckConstraint("CK_TemplateAssets_Kind", $"\"Kind\" IN ({kinds})");
                table.HasCheckConstraint("CK_TemplateAssets_FileName_Length", $"length(\"FileName\") <= {TemplateAsset.FILE_NAME_MAX}");
            });
        });

        modelBuilder.Entity<TemplateViewer>(viewer =>
        {
            viewer.HasKey(v => new { v.TemplateId, v.Email });
            viewer.HasOne<TemplateRecord>().WithMany().HasForeignKey(v => v.TemplateId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<TemplateUpload>(upload =>
        {
            upload.HasKey(u => u.TokenHash);
            upload.HasOne<TemplateRecord>().WithMany().HasForeignKey(u => u.TemplateId).OnDelete(DeleteBehavior.Restrict);
            upload.HasIndex(u => u.TemplateId);
            upload.Property(u => u.Kind).HasConversion(kind);
            upload.Property(u => u.FileName).HasMaxLength(TemplateAsset.FILE_NAME_MAX);
            upload.ToTable(table =>
            {
                table.HasCheckConstraint("CK_TemplateUploads_Kind", $"\"Kind\" IN ({kinds})");
                table.HasCheckConstraint("CK_TemplateUploads_FileName_Length", $"length(\"FileName\") <= {TemplateAsset.FILE_NAME_MAX}");
            });
        });
    }

    // SW-569's files of a deck. Nothing is deleted, so every foreign key is Restrict.
    private static void ConfigureDeckFiles(ModelBuilder modelBuilder)
    {
        const int idLength = 15;
        modelBuilder.Entity<DeckFile>(file =>
        {
            file.ToTable("DeckFiles", table =>
            {
                table.HasCheckConstraint("CK_DeckFiles_Name_Length", $"length(\"Name\") BETWEEN 1 AND {DeckFileLimits.NAME_MAX}");
                table.HasCheckConstraint("CK_DeckFiles_Note_Length", $"\"Note\" IS NULL OR length(\"Note\") <= {DeckFileLimits.NOTE_MAX}");
                table.HasCheckConstraint("CK_DeckFiles_CurrentVersion", "\"CurrentVersion\" >= 1");
            });
            file.Property(f => f.Id).HasMaxLength(idLength);
            file.Property(f => f.DeckId).HasMaxLength(DeckIds.LENGTH);
            file.Property(f => f.Name).HasMaxLength(DeckFileLimits.NAME_MAX);
            file.Property(f => f.NameKey).HasMaxLength(DeckFileLimits.NAME_MAX);
            file.Property(f => f.Note).HasMaxLength(DeckFileLimits.NOTE_MAX);
            file.HasOne<Deck>().WithMany().HasForeignKey(f => f.DeckId).OnDelete(DeleteBehavior.Restrict);
            file.HasIndex(f => new { f.DeckId, f.NameKey }).IsUnique().HasFilter("\"RemovedAt\" IS NULL");
        });

        modelBuilder.Entity<DeckFileVersion>(version =>
        {
            version.ToTable("DeckFileVersions", table =>
            {
                table.HasCheckConstraint("CK_DeckFileVersions_Number", "\"Number\" >= 1");
                table.HasCheckConstraint("CK_DeckFileVersions_Bytes", $"\"Bytes\" BETWEEN 1 AND {DeckFileLimits.BYTES_MAX}");
                table.HasCheckConstraint("CK_DeckFileVersions_ActorKind", OneOf<ActorKind>("ActorKind"));
                table.HasCheckConstraint("CK_DeckFileVersions_Via", OneOf<ActorVia>("Via"));
            });
            version.Property(v => v.FileId).HasMaxLength(idLength);
            version.Property(v => v.Sha256).HasMaxLength(64);
            version.Property(v => v.ActorKind).HasConversion<string>();
            version.Property(v => v.Via).HasConversion<string>();
            version.HasOne<DeckFile>().WithMany().HasForeignKey(v => v.FileId).OnDelete(DeleteBehavior.Restrict);
            version.HasIndex(v => new { v.FileId, v.Number }).IsUnique();
        });

        modelBuilder.Entity<DeckFileSlide>(link =>
        {
            link.ToTable("DeckFileSlides");
            link.HasKey(l => new { l.FileId, l.SlideId });
            link.Property(l => l.FileId).HasMaxLength(idLength);
            link.HasOne<DeckFile>().WithMany().HasForeignKey(l => l.FileId).OnDelete(DeleteBehavior.Restrict);
            link.HasOne<Slide>().WithMany().HasForeignKey(l => l.SlideId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<DeckFileUpload>(upload =>
        {
            upload.ToTable("DeckFileUploads");
            upload.HasKey(u => u.TokenHash);
            upload.Property(u => u.DeckId).HasMaxLength(DeckIds.LENGTH);
            upload.Property(u => u.FileId).HasMaxLength(idLength);
            upload.Property(u => u.Name).HasMaxLength(DeckFileLimits.NAME_MAX);
            upload.Property(u => u.Note).HasMaxLength(DeckFileLimits.NOTE_MAX);
            upload.HasOne<Deck>().WithMany().HasForeignKey(u => u.DeckId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<DeckFileDownload>(download =>
        {
            download.ToTable("DeckFileDownloads");
            download.HasKey(d => d.TokenHash);
            download.Property(d => d.FileId).HasMaxLength(idLength);
            download.HasOne<DeckFile>().WithMany().HasForeignKey(d => d.FileId).OnDelete(DeleteBehavior.Restrict);
            download.HasOne<DeckFileVersion>().WithMany().HasForeignKey(d => d.VersionId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<DeckFileHandout>(handout =>
        {
            handout.ToTable("DeckFileHandouts");
            handout.HasKey(h => new { h.SessionId, h.FileId });
            handout.Property(h => h.FileId).HasMaxLength(idLength);
            handout.HasOne<AudienceSession>().WithMany().HasForeignKey(h => h.SessionId).OnDelete(DeleteBehavior.Restrict);
            handout.HasOne<DeckFile>().WithMany().HasForeignKey(h => h.FileId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<DeckFileGuestLink>(link =>
        {
            link.ToTable("DeckFileGuestLinks");
            link.HasKey(l => l.TokenHash);
            link.Property(l => l.FileId).HasMaxLength(idLength);
            link.HasOne<DeckFile>().WithMany().HasForeignKey(l => l.FileId).OnDelete(DeleteBehavior.Restrict);
            link.HasOne<AudienceSession>().WithMany().HasForeignKey(l => l.SessionId).OnDelete(DeleteBehavior.Restrict);
        });
    }

    // SW-1405's playbooks: a row per saved procedure and a viewer row per person it is shared with. Every foreign key is Restrict.
    private static void ConfigurePageFiles(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<PageFileRecord>(file =>
        {
            file.ToTable("PageFiles", table =>
            {
                table.HasCheckConstraint("CK_PageFiles_Name_Length", $"length(\"Name\") BETWEEN 1 AND {PageLimits.FILE_NAME_MAX}");
                table.HasCheckConstraint("CK_PageFiles_Bytes", $"\"Bytes\" BETWEEN 0 AND {PageLimits.FILE_BYTES_MAX}");
                table.HasCheckConstraint("CK_PageFiles_Position", $"\"Position\" BETWEEN 0 AND {PageLimits.FILES_MAX - 1}");
                table.HasCheckConstraint("CK_PageFiles_ChangedVia", OneOf<ActorVia>("ChangedVia"));
            });
            file.Property(f => f.Id).HasMaxLength(PageFileRecord.ID_PREFIX.Length + DeckIds.LENGTH);
            file.Property(f => f.PageId).HasMaxLength(PageRecord.ID_PREFIX.Length + DeckIds.LENGTH);
            file.Property(f => f.Name).HasMaxLength(PageLimits.FILE_NAME_MAX);
            file.Property(f => f.ChangedVia).HasConversion<string>();
            file.HasOne<PageRecord>().WithMany().HasForeignKey(f => f.PageId).OnDelete(DeleteBehavior.Restrict);
            file.HasIndex(f => f.PageId);
        });

        modelBuilder.Entity<PageFileUpload>(upload =>
        {
            upload.ToTable("PageFileUploads", table => table.HasCheckConstraint("CK_PageFileUploads_ChangedVia", OneOf<ActorVia>("ChangedVia")));
            upload.HasKey(u => u.TokenHash);
            upload.Property(u => u.PageId).HasMaxLength(PageRecord.ID_PREFIX.Length + DeckIds.LENGTH);
            upload.Property(u => u.Name).HasMaxLength(PageLimits.FILE_NAME_MAX);
            upload.Property(u => u.ChangedVia).HasConversion<string>();
            upload.HasOne<PageRecord>().WithMany().HasForeignKey(u => u.PageId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PageFileDownload>(download =>
        {
            download.ToTable("PageFileDownloads");
            download.HasKey(d => d.TokenHash);
            download.Property(d => d.FileId).HasMaxLength(PageFileRecord.ID_PREFIX.Length + DeckIds.LENGTH);
            download.HasOne<PageFileRecord>().WithMany().HasForeignKey(d => d.FileId).OnDelete(DeleteBehavior.Restrict);
        });
    }

    private static void ConfigurePlaybooks(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<PlaybookRecord>(playbook =>
        {
            playbook.ToTable(table =>
            {
                table.HasCheckConstraint("CK_Playbooks_Access", OneOf<DeckSharing>("Access"));
                table.HasCheckConstraint("CK_Playbooks_Name_Length", $"length(\"Name\") BETWEEN 1 AND {PlaybookLimits.NAME_MAX}");
                table.HasCheckConstraint("CK_Playbooks_ShortName_Length", $"length(\"ShortName\") BETWEEN {PlaybookLimits.SHORT_NAME_MIN} AND {PlaybookLimits.SHORT_NAME_MAX}");
                table.HasCheckConstraint("CK_Playbooks_Purpose_Length", $"length(\"Purpose\") BETWEEN 1 AND {PlaybookLimits.PURPOSE_MAX}");
                table.HasCheckConstraint("CK_Playbooks_Prompt_Length", $"length(\"Prompt\") BETWEEN 0 AND {PageLimits.TEXT_MAX}");
                table.HasCheckConstraint("CK_Playbooks_Visibility", OneOf<Visibility>("Visibility"));
                table.HasCheckConstraint("CK_Playbooks_UpdatedVia", OneOf<ActorVia>("UpdatedVia"));
            });
            playbook.Property(p => p.Id).HasMaxLength(PlaybookRecord.ID_PREFIX.Length + DeckIds.LENGTH);
            playbook.Property(p => p.Name).HasMaxLength(PlaybookLimits.NAME_MAX);
            playbook.Property(p => p.ShortName).HasMaxLength(PlaybookLimits.SHORT_NAME_MAX);
            playbook.Property(p => p.Purpose).HasMaxLength(PlaybookLimits.PURPOSE_MAX);
            playbook.Property(p => p.Access).HasConversion<string>();
            playbook.Property(p => p.Visibility).HasConversion<string>().HasMaxLength(16);
            playbook.Property(p => p.UpdatedVia).HasConversion<string>();
            playbook.HasOne<User>().WithMany().HasForeignKey(p => p.OwnerId).OnDelete(DeleteBehavior.Restrict);
            playbook.HasIndex(p => p.OwnerId);
            playbook.HasIndex(p => new { p.OwnerId, p.ShortName }).IsUnique().HasFilter("\"DeletedAt\" IS NULL").HasDatabaseName("IX_Playbooks_OwnerId_ShortName");
        });

        modelBuilder.Entity<PlaybookViewer>(viewer =>
        {
            viewer.HasKey(v => new { v.PlaybookId, v.Email });
            viewer.HasOne<PlaybookRecord>().WithMany().HasForeignKey(v => v.PlaybookId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PageRecord>(page =>
        {
            page.ToTable(table =>
            {
                table.HasCheckConstraint("CK_Pages_Name_Length", $"length(\"Name\") BETWEEN 1 AND {PageLimits.NAME_MAX}");
                table.HasCheckConstraint("CK_Pages_ShortName_Length", $"length(\"ShortName\") BETWEEN {PageLimits.SHORT_NAME_MIN} AND {PageLimits.SHORT_NAME_MAX}");
                table.HasCheckConstraint("CK_Pages_Purpose_Length", $"length(\"Purpose\") BETWEEN 1 AND {PageLimits.PURPOSE_MAX}");
                table.HasCheckConstraint("CK_Pages_Text_Length", $"length(\"Text\") BETWEEN 1 AND {PageLimits.TEXT_MAX}");
                table.HasCheckConstraint("CK_Pages_Visibility", OneOf<Visibility>("Visibility"));
                table.HasCheckConstraint("CK_Pages_UpdatedVia", OneOf<ActorVia>("UpdatedVia"));
            });
            page.Property(p => p.Id).HasMaxLength(PageRecord.ID_PREFIX.Length + DeckIds.LENGTH);
            page.Property(p => p.Name).HasMaxLength(PageLimits.NAME_MAX);
            page.Property(p => p.ShortName).HasMaxLength(PageLimits.SHORT_NAME_MAX);
            page.Property(p => p.Purpose).HasMaxLength(PageLimits.PURPOSE_MAX);
            page.Property(p => p.Visibility).HasConversion<string>().HasMaxLength(16);
            page.Property(p => p.UpdatedVia).HasConversion<string>();
            page.HasOne<User>().WithMany().HasForeignKey(p => p.OwnerId).OnDelete(DeleteBehavior.Restrict);
            page.HasIndex(p => p.OwnerId);
            page.HasIndex(p => new { p.OwnerId, p.ShortName }).IsUnique().HasFilter("\"DeletedAt\" IS NULL").HasDatabaseName("IX_Pages_OwnerId_ShortName");
        });

        modelBuilder.Entity<PlaybookPartRecord>(part =>
        {
            part.ToTable(table =>
            {
                table.HasCheckConstraint("CK_PlaybookParts_Position", $"\"Position\" BETWEEN 0 AND {PageLimits.PARTS_MAX - 1}");
                table.HasCheckConstraint("CK_PlaybookParts_Kind", OneOf<PlaybookPartKind>("Kind"));
                table.HasCheckConstraint("CK_PlaybookParts_KindPage", "(\"Kind\" = 'Prompt') = (\"PageId\" IS NULL)");
            });
            part.HasKey(p => new { p.PlaybookId, p.Position });
            part.Property(p => p.PlaybookId).HasMaxLength(PlaybookRecord.ID_PREFIX.Length + DeckIds.LENGTH);
            part.Property(p => p.Kind).HasConversion<string>().HasMaxLength(16);
            part.Property(p => p.PageId).HasMaxLength(PageRecord.ID_PREFIX.Length + DeckIds.LENGTH);
            part.Property(p => p.PageName).HasMaxLength(PageLimits.NAME_MAX);
            part.HasOne<PlaybookRecord>().WithMany().HasForeignKey(p => p.PlaybookId).OnDelete(DeleteBehavior.Restrict);
            part.HasOne<PageRecord>().WithMany().HasForeignKey(p => p.PageId).OnDelete(DeleteBehavior.Restrict);
            part.HasIndex(p => p.PageId);
            part.HasIndex(p => p.PlaybookId).IsUnique().HasFilter("\"Kind\" = 'Prompt'").HasDatabaseName("IX_PlaybookParts_PlaybookId_Prompt");
        });

        modelBuilder.Entity<PlaybookVisibilityChange>(change =>
        {
            change.ToTable(table => table.HasCheckConstraint("CK_PlaybookVisibilityChanges_WasAccess", "\"WasAccess\" IN ('Link', 'Named')"));
            change.HasKey(c => c.PlaybookId);
            change.Property(c => c.PlaybookId).HasMaxLength(PlaybookRecord.ID_PREFIX.Length + DeckIds.LENGTH);
            change.Property(c => c.WasAccess).HasMaxLength(16);
            change.HasOne<PlaybookRecord>().WithMany().HasForeignKey(c => c.PlaybookId).OnDelete(DeleteBehavior.Restrict);
            change.HasOne<User>().WithMany().HasForeignKey(c => c.OwnerId).OnDelete(DeleteBehavior.Restrict);
            change.HasIndex(c => c.OwnerId);
        });
    }

    // SW-8's open-response rows: one per word-cloud or open-text slide, its rounds per live session, and the guests' entries.
    // Every foreign key is Restrict, so app code removes its rows itself where it removes any.
    private static void ConfigureOpenResponses(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<OpenResponse>(response =>
        {
            response.Property(r => r.DeckId).HasMaxLength(DeckIds.LENGTH);
            response.Property(r => r.Kind).HasConversion<string>();
            response.HasOne<Deck>().WithMany().HasForeignKey(r => r.DeckId).OnDelete(DeleteBehavior.Restrict);
            response.HasOne<Slide>().WithOne().HasForeignKey<OpenResponse>(r => r.SlideId).OnDelete(DeleteBehavior.Restrict);
            response.HasIndex(r => r.SlideId).IsUnique();
            response.HasOne<QuickPoll>().WithOne().HasForeignKey<OpenResponse>(r => r.QuickPollId).OnDelete(DeleteBehavior.Restrict);
            response.HasIndex(r => r.QuickPollId).IsUnique();
            response.ToTable(table =>
            {
                table.HasCheckConstraint("CK_OpenResponses_Kind", OneOf<OpenResponseKind>("Kind"));
                table.HasCheckConstraint("CK_OpenResponses_Owner", "(\"SlideId\" IS NULL) <> (\"QuickPollId\" IS NULL)");
            });
        });

        modelBuilder.Entity<OpenRound>(round =>
        {
            round.HasOne<OpenResponse>().WithMany().HasForeignKey(r => r.OpenResponseId).OnDelete(DeleteBehavior.Restrict);
            round.HasOne<AudienceSession>().WithMany().HasForeignKey(r => r.SessionId).OnDelete(DeleteBehavior.Restrict);
            round.HasIndex(r => new { r.OpenResponseId, r.SessionId, r.Number }).IsUnique();
            // Every instance asks for the next deadline every few seconds, so that only reads the rounds still open. A
            // poll's rounds already have such an index (IX_PollRounds_SessionId_Kind_Open).
            round.HasIndex(r => r.ClosesAt).HasFilter("\"ClosedAt\" IS NULL");
            round.ToTable(table =>
            {
                table.HasCheckConstraint("CK_OpenRounds_Number", "\"Number\" >= 1");
                table.HasCheckConstraint("CK_OpenRounds_Revision", "\"Revision\" >= 0");
            });
        });

        modelBuilder.Entity<OpenEntry>(entry =>
        {
            entry.HasOne<OpenRound>().WithMany().HasForeignKey(e => e.RoundId).OnDelete(DeleteBehavior.Restrict);
            entry.Property(e => e.GuestId).HasMaxLength(32);
            entry.Property(e => e.Text).HasMaxLength(OpenTextRules.MAX_TEXT_LENGTH);
            entry.Property(e => e.TextKey).HasMaxLength(OpenTextRules.MAX_TEXT_LENGTH);
            entry.HasIndex(e => new { e.RoundId, e.GuestId, e.Position }).IsUnique();
            entry.HasIndex(e => new { e.RoundId, e.TextKey });
            entry.HasIndex(e => new { e.RoundId, e.Arrival });
            // SQLite ignores a column's length, so the limits are checks.
            entry.ToTable(table =>
            {
                table.HasCheckConstraint("CK_OpenEntries_Position", "\"Position\" >= 0");
                table.HasCheckConstraint("CK_OpenEntries_Text_Length", $"length(\"Text\") <= {OpenTextRules.MAX_TEXT_LENGTH}");
                table.HasCheckConstraint("CK_OpenEntries_TextKey_Length", $"length(\"TextKey\") <= {OpenTextRules.MAX_TEXT_LENGTH}");
            });
        });
    }

    // The server's simple settings, one row per key (SW-2307).
    private static void ConfigureServerSettings(ModelBuilder modelBuilder)
        => modelBuilder.Entity<ServerSettingRow>(setting =>
        {
            setting.ToTable("ServerSettings");
            setting.HasKey(s => s.Key);
            setting.Property(s => s.Key).HasMaxLength(ServerSettingRow.KEY_LENGTH);
            setting.Property(s => s.Value).HasMaxLength(ServerSettingRow.VALUE_LENGTH);
            setting.HasOne<User>().WithMany().HasForeignKey(s => s.ChangedByUserId).OnDelete(DeleteBehavior.Restrict);
        });

    // SW-943's translation engine rows (K8): the one settings row and the language-pair overrides. A pair is stored once with
    // LangA < LangB by ordinal (SQLite's default BINARY collation compares the same way), and at most one live override (no
    // RemovedAt) exists per pair, so two concurrent adds can't both land. People are never deleted and override rows are only
    // ever soft-deleted, so every foreign key is Restrict.
    private static void ConfigureTranslationEngine(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<TranslationEngineSettingsRow>(settings =>
        {
            settings.ToTable("TranslationEngineSettings", table =>
                table.HasCheckConstraint("CK_TranslationEngineSettings_Single", $"\"Id\" = {TranslationEngineSettingsRow.SINGLE_ID}"));
            settings.HasKey(s => s.Id);
            settings.Property(s => s.Id).ValueGeneratedNever();
            settings.HasOne<User>().WithMany().HasForeignKey(s => s.ChangedByUserId).OnDelete(DeleteBehavior.Restrict);
        });

        // The caption debug switch: one row, like the settings row.
        modelBuilder.Entity<TranslationDebugSettingsRow>(debug =>
        {
            debug.ToTable("TranslationDebugSettings", table =>
                table.HasCheckConstraint("CK_TranslationDebugSettings_Single", $"\"Id\" = {TranslationDebugSettingsRow.SINGLE_ID}"));
            debug.HasKey(d => d.Id);
            debug.Property(d => d.Id).ValueGeneratedNever();
            debug.HasOne<User>().WithMany().HasForeignKey(d => d.ChangedByUserId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<TranslationPairOverrideRow>(pair =>
        {
            pair.ToTable("TranslationPairOverrides", table =>
                table.HasCheckConstraint("CK_TranslationPairOverrides_Pair_Order", "\"LangA\" < \"LangB\""));
            pair.HasKey(p => p.Id);
            pair.HasIndex(p => new { p.LangA, p.LangB }).IsUnique().HasFilter("\"RemovedAt\" IS NULL").HasDatabaseName("IX_TranslationPairOverrides_Pair_Live");
            pair.HasOne<User>().WithMany().HasForeignKey(p => p.ChangedByUserId).OnDelete(DeleteBehavior.Restrict);
        });

        // SW-1261: OpenRouter models an admin added. At most one live row per remote model (the index refuses a race between
        // two adds), and rows are only soft-deleted, so an Id is never reused.
        modelBuilder.Entity<TranslationHostedModelRow>(model =>
        {
            model.ToTable("TranslationHostedModels");
            model.HasKey(m => m.Id);
            model.Property(m => m.Id).HasMaxLength(120);
            model.Property(m => m.DisplayName).HasMaxLength(60);
            model.Property(m => m.RemoteModel).HasMaxLength(200);
            model.HasIndex(m => m.RemoteModel).IsUnique().HasFilter("\"RemovedAt\" IS NULL").HasDatabaseName("IX_TranslationHostedModels_RemoteModel_Live");
            model.HasOne<User>().WithMany().HasForeignKey(m => m.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
            model.HasOne<User>().WithMany().HasForeignKey(m => m.RemovedByUserId).OnDelete(DeleteBehavior.Restrict);
        });
    }

    // The live speech tables (L8): the model catalogue, the caption lines and their deliveries, and the pairing codes behind the
    // sign-in QR. People and decks are never deleted and these rows are only soft-deleted or kept, so every foreign key is Restrict.
    private static void ConfigureLiveSpeech(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<SpeechModelRow>(model =>
        {
            model.ToTable("SpeechModels", table => table.HasCheckConstraint("CK_SpeechModels_Purpose", "\"Purpose\" IN ('stt', 'vad')"));
            model.HasKey(m => m.Id);
            model.HasOne<User>().WithMany().HasForeignKey(m => m.ChangedByUserId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<CaptionLineRow>(line =>
        {
            line.ToTable("CaptionLines", table => table.HasCheckConstraint("CK_CaptionLines_CleanupOutcome", "\"CleanupOutcome\" IS NULL OR " + OneOf<CleanupOutcome>("CleanupOutcome")));
            line.HasKey(l => l.Id);
            line.HasOne<Deck>().WithMany().HasForeignKey(l => l.DeckId).OnDelete(DeleteBehavior.Restrict);
            line.HasIndex(l => new { l.RunId, l.Seq }).IsUnique();
            line.HasIndex(l => l.DeckId);
            // The translation log's talks list and reads (SW-1462 C1).
            line.HasIndex(l => new { l.Logged, l.RunId });
            line.Property(l => l.CleanupOutcome).HasConversion<string>();
        });

        modelBuilder.Entity<DeckCorrectionRow>(correction =>
        {
            correction.ToTable("DeckCorrections");
            correction.HasKey(c => c.Id);
            correction.HasOne<Deck>().WithMany().HasForeignKey(c => c.DeckId).OnDelete(DeleteBehavior.Cascade);
            correction.HasIndex(c => new { c.DeckId, c.Position });
        });

        modelBuilder.Entity<CaptionDeliveryRow>(delivery =>
        {
            delivery.ToTable("CaptionDeliveries", table => table.HasCheckConstraint("CK_CaptionDeliveries_Outcome", OneOf<TranslationOutcome>("Outcome")));
            delivery.HasKey(d => d.Id);
            delivery.Property(d => d.Outcome).HasConversion<string>();
            delivery.HasOne<CaptionLineRow>().WithMany().HasForeignKey(d => d.LineId).OnDelete(DeleteBehavior.Restrict);
            delivery.HasIndex(d => d.LineId);
        });

        modelBuilder.Entity<DevicePairingCodeRow>(code =>
        {
            code.ToTable("DevicePairingCodes");
            code.HasKey(c => c.Id);
            code.HasIndex(c => c.CodeHash).IsUnique();
            code.HasOne<User>().WithMany().HasForeignKey(c => c.UserId).OnDelete(DeleteBehavior.Restrict);
            code.HasIndex(c => c.UserId);
        });
    }

    // The teams a deployment's directory sends, what is shared with them and with named people, and each sync (SW-1614).
    // Removing sets DeletedAt or RemovedAt, so every foreign key is Restrict.
    private static void ConfigureTeamDirectory(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<DirectoryGroup>(team =>
        {
            team.ToTable("DirectoryGroups", table =>
            {
                table.HasCheckConstraint("CK_DirectoryGroups_ExternalId_Length", $"length(\"ExternalId\") BETWEEN 1 AND {DirectoryGroup.EXTERNAL_ID_MAX}");
                table.HasCheckConstraint("CK_DirectoryGroups_Name_Length", $"length(\"Name\") BETWEEN 1 AND {DirectoryGroup.NAME_MAX}");
            });
            team.Property(g => g.Id).HasMaxLength(DirectoryGroup.ID_PREFIX.Length + DeckIds.LENGTH);
            team.Property(g => g.ExternalId).HasMaxLength(DirectoryGroup.EXTERNAL_ID_MAX);
            team.Property(g => g.Name).HasMaxLength(DirectoryGroup.NAME_MAX);
            // Over live and deleted rows: a returning id revives its row.
            team.HasIndex(g => g.ExternalId).IsUnique();
        });

        modelBuilder.Entity<DirectoryGroupMember>(member =>
        {
            member.ToTable("DirectoryGroupMembers");
            member.HasKey(m => new { m.GroupId, m.Email });
            member.Property(m => m.Email).HasMaxLength(DirectoryGroupMember.EMAIL_MAX);
            member.HasOne<DirectoryGroup>().WithMany().HasForeignKey(m => m.GroupId).OnDelete(DeleteBehavior.Restrict);
            member.HasIndex(m => m.Email);
        });

        modelBuilder.Entity<DeckGroupGrant>(grant =>
        {
            grant.ToTable("DeckGroupGrants");
            grant.HasKey(g => new { g.DeckId, g.GroupId });
            grant.HasOne<Deck>().WithMany().HasForeignKey(g => g.DeckId).OnDelete(DeleteBehavior.Restrict);
            grant.HasOne<DirectoryGroup>().WithMany().HasForeignKey(g => g.GroupId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PlaybookGroupGrant>(grant =>
        {
            grant.ToTable("PlaybookGroupGrants");
            grant.HasKey(g => new { g.PlaybookId, g.GroupId });
            grant.HasOne<PlaybookRecord>().WithMany().HasForeignKey(g => g.PlaybookId).OnDelete(DeleteBehavior.Restrict);
            grant.HasOne<DirectoryGroup>().WithMany().HasForeignKey(g => g.GroupId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PageGroupGrant>(grant =>
        {
            grant.ToTable("PageGroupGrants");
            grant.HasKey(g => new { g.PageId, g.GroupId });
            grant.HasOne<PageRecord>().WithMany().HasForeignKey(g => g.PageId).OnDelete(DeleteBehavior.Restrict);
            grant.HasOne<DirectoryGroup>().WithMany().HasForeignKey(g => g.GroupId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PlaybookPersonGrant>(grant =>
        {
            grant.ToTable("PlaybookPersonGrants");
            grant.HasKey(g => new { g.PlaybookId, g.Email });
            grant.Property(g => g.Email).HasMaxLength(DirectoryGroupMember.EMAIL_MAX);
            grant.HasOne<PlaybookRecord>().WithMany().HasForeignKey(g => g.PlaybookId).OnDelete(DeleteBehavior.Restrict);
            grant.HasIndex(g => g.Email);
        });

        modelBuilder.Entity<PagePersonGrant>(grant =>
        {
            grant.ToTable("PagePersonGrants");
            grant.HasKey(g => new { g.PageId, g.Email });
            grant.Property(g => g.Email).HasMaxLength(DirectoryGroupMember.EMAIL_MAX);
            grant.HasOne<PageRecord>().WithMany().HasForeignKey(g => g.PageId).OnDelete(DeleteBehavior.Restrict);
            grant.HasIndex(g => g.Email);
        });

        modelBuilder.Entity<DirectorySyncRun>(run =>
        {
            run.ToTable("DirectorySyncRuns", table =>
            {
                table.HasCheckConstraint("CK_DirectorySyncRuns_Result", OneOf<DirectorySyncResult>("Result"));
                table.HasCheckConstraint("CK_DirectorySyncRuns_Message_Length", $"\"Message\" IS NULL OR length(\"Message\") <= {DirectorySyncRun.MESSAGE_MAX}");
            });
            run.Property(r => r.Result).HasConversion<string>().HasMaxLength(16);
            run.Property(r => r.Message).HasMaxLength(DirectorySyncRun.MESSAGE_MAX);
        });
        ConfigureBackups(modelBuilder);
    }

    // One settings row, and a run log whose three unique indexes let only one run be running, one be queued and one take
    // each scheduled time, whichever instance writes.
    private static void ConfigureBackups(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<BackupSettingsRow>(settings =>
        {
            settings.ToTable("BackupSettings", table =>
                table.HasCheckConstraint("CK_BackupSettings_Id", $"\"Id\" = {BackupSettingsRow.ONLY_ID}"));
            settings.Property(s => s.Id).ValueGeneratedNever();
        });

        modelBuilder.Entity<BackupRunRow>(run =>
        {
            run.ToTable("BackupRuns");
            run.Property(r => r.Id).ValueGeneratedNever();
            run.Property(r => r.Trigger).HasConversion<string>().HasMaxLength(16);
            run.Property(r => r.State).HasConversion<string>().HasMaxLength(16);
            run.HasIndex(r => r.State, BackupRunRow.ONE_RUNNING).IsUnique()
                .HasFilter($"\"State\" = '{nameof(BackupRunState.Running)}'");
            run.HasIndex(r => r.State, BackupRunRow.ONE_QUEUED).IsUnique()
                .HasFilter($"\"State\" = '{nameof(BackupRunState.Queued)}'");
            run.HasIndex(r => r.ScheduledFor, BackupRunRow.ONE_PER_OCCURRENCE).IsUnique()
                .HasFilter("\"ScheduledFor\" IS NOT NULL");
        });
    }

    // Folders and placements belong to one person. Nothing cascades: a folder is soft-deleted, a placement is updated, and
    // app code removes neither.
    private static void ConfigureDeckFolders(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<DeckFolder>(folder =>
        {
            // SQLite ignores a column's length, so the limit is a check.
            folder.ToTable("DeckFolders", table =>
                table.HasCheckConstraint("CK_DeckFolders_Name_Length", $"length(\"Name\") <= {DeckFolder.NAME_MAX}"));
            folder.Property(f => f.Id).HasMaxLength(DeckFolder.ID_PREFIX.Length + DeckIds.LENGTH);
            folder.Property(f => f.Name).HasMaxLength(DeckFolder.NAME_MAX);
            folder.HasOne<User>().WithMany().HasForeignKey(f => f.OwnerId).OnDelete(DeleteBehavior.Restrict);
            folder.HasIndex(f => f.OwnerId);
        });

        modelBuilder.Entity<DeckPlacement>(placement =>
        {
            placement.ToTable("DeckPlacements");
            placement.HasKey(p => new { p.UserId, p.DeckId });
            placement.HasOne<User>().WithMany().HasForeignKey(p => p.UserId).OnDelete(DeleteBehavior.Restrict);
            placement.HasOne<Deck>().WithMany().HasForeignKey(p => p.DeckId).OnDelete(DeleteBehavior.Restrict);
            placement.HasOne<DeckFolder>().WithMany().HasForeignKey(p => p.FolderId).OnDelete(DeleteBehavior.Restrict);
        });
    }

    // A check that the column holds one of the enum's names, as HasConversion<string>() stores them.
    private static string OneOf<T>(string column) where T : struct, Enum
        => $"\"{column}\" IN ({string.Join(", ", Enum.GetNames<T>().Select(name => $"'{name}'"))})";
}
