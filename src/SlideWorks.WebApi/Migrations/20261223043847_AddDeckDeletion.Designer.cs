using System;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using SlideWorks.WebApi.Data;

#nullable disable

namespace SlideWorks.WebApi.Migrations
{
    [DbContext(typeof(SqliteAppDbContext))]
    [Migration("20261223043847_AddDeckDeletion")]
    partial class AddDeckDeletion
    {
        protected override void BuildTargetModel(ModelBuilder modelBuilder)
        {
#pragma warning disable 612, 618
            modelBuilder.HasAnnotation("ProductVersion", "10.0.15");

            modelBuilder.Entity("SlideWorks.WebApi.Features.Accounts.User", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<string>("Access")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long?>("AccessChangedAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid?>("AccessChangedBy")
                        .HasColumnType("TEXT");

                    b.Property<string>("AvatarColour")
                        .HasColumnType("TEXT");

                    b.Property<long>("CreatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Email")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("GoogleSubject")
                        .HasColumnType("TEXT");

                    b.Property<bool>("IsAdmin")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Name")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<bool>("NameSetByPerson")
                        .HasColumnType("INTEGER");

                    b.Property<string>("PhotoContentType")
                        .HasColumnType("TEXT");

                    b.Property<string>("PhotoId")
                        .HasColumnType("TEXT");

                    b.Property<string>("PictureUrl")
                        .HasColumnType("TEXT");

                    b.Property<string>("TimeZone")
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.HasIndex("Email")
                        .IsUnique();

                    b.HasIndex("GoogleSubject")
                        .IsUnique();

                    b.ToTable("Users");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Activity.ActivityEntryRow", b =>
                {
                    b.Property<long>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("INTEGER");

                    b.Property<string>("ActorKind")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("ActorName")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<Guid?>("ActorUserId")
                        .HasColumnType("TEXT");

                    b.Property<long>("At")
                        .HasColumnType("INTEGER");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Summary")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Tool")
                        .HasColumnType("TEXT");

                    b.Property<string>("Via")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.HasIndex("DeckId", "At");

                    b.ToTable("ActivityEntries");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Decks.Deck", b =>
                {
                    b.Property<string>("Id")
                        .HasMaxLength(12)
                        .HasColumnType("TEXT");

                    b.Property<string>("Author")
                        .HasColumnType("TEXT");

                    b.Property<string>("ChromeJson")
                        .HasColumnType("TEXT");

                    b.Property<long>("CreatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<long?>("DeletedAt")
                        .HasColumnType("INTEGER");

                    b.Property<bool>("Draft")
                        .HasColumnType("INTEGER");

                    b.Property<string>("JoinCode")
                        .IsRequired()
                        .HasMaxLength(6)
                        .HasColumnType("TEXT");

                    b.Property<string>("LogoImageId")
                        .HasColumnType("TEXT");

                    b.Property<Guid>("OwnerId")
                        .HasColumnType("TEXT");

                    b.Property<string>("Palette")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("PaletteTokensJson")
                        .HasColumnType("TEXT");

                    b.Property<string>("PartsJson")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long>("Revision")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Sharing")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Slug")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Subtitle")
                        .HasColumnType("TEXT");

                    b.Property<int?>("TalkMinutes")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Template")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<int?>("TemplateVersion")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Title")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long>("UpdatedAt")
                        .HasColumnType("INTEGER");

                    b.HasKey("Id");

                    b.HasIndex("JoinCode")
                        .IsUnique();

                    b.HasIndex("OwnerId");

                    b.ToTable("Decks");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.DeviceSessions.Data.DeviceSession", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<long>("CreatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("DeviceName")
                        .IsRequired()
                        .HasMaxLength(80)
                        .HasColumnType("TEXT");

                    b.Property<string>("EndReason")
                        .HasColumnType("TEXT");

                    b.Property<long?>("EndedAt")
                        .HasColumnType("INTEGER");

                    b.Property<long>("ExpiresAt")
                        .HasColumnType("INTEGER");

                    b.Property<long>("LastUsedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("SecretHash")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<Guid>("UserId")
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.HasIndex("SecretHash")
                        .IsUnique();

                    b.HasIndex("UserId");

                    b.ToTable("DeviceSessions", t =>
                        {
                            t.HasCheckConstraint("CK_DeviceSessions_DeviceName_Length", "length(\"DeviceName\") <= 80");

                            t.HasCheckConstraint("CK_DeviceSessions_EndReason", "\"EndReason\" IS NULL OR \"EndReason\" IN ('AppSignOut', 'WebSignOut', 'Expired', 'AccessChanged')");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.DeviceSessions.Data.DeviceSignInCode", b =>
                {
                    b.Property<string>("CodeHash")
                        .HasColumnType("TEXT");

                    b.Property<long?>("AccessStamp")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Challenge")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long>("CreatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("DeviceName")
                        .IsRequired()
                        .HasMaxLength(80)
                        .HasColumnType("TEXT");

                    b.Property<long?>("UsedAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid>("UserId")
                        .HasColumnType("TEXT");

                    b.HasKey("CodeHash");

                    b.HasIndex("UserId");

                    b.ToTable("DeviceSignInCodes", t =>
                        {
                            t.HasCheckConstraint("CK_DeviceSignInCodes_DeviceName_Length", "length(\"DeviceName\") <= 80");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Images.DeckImage", b =>
                {
                    b.Property<string>("Id")
                        .HasMaxLength(14)
                        .HasColumnType("TEXT");

                    b.Property<string>("ContentType")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Name")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long?>("SizeBytes")
                        .HasColumnType("INTEGER");

                    b.Property<string>("StoragePath")
                        .HasColumnType("TEXT");

                    b.Property<long?>("UploadExpiresAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("UploadTokenHash")
                        .HasColumnType("TEXT");

                    b.Property<long?>("UploadedAt")
                        .HasColumnType("INTEGER");

                    b.HasKey("Id");

                    b.HasIndex("DeckId");

                    b.HasIndex("UploadTokenHash")
                        .IsUnique();

                    b.ToTable("DeckImages");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Live.AudienceJoin", b =>
                {
                    b.Property<Guid>("SessionId")
                        .HasColumnType("TEXT");

                    b.Property<string>("GuestId")
                        .HasColumnType("TEXT");

                    b.Property<long>("JoinedAt")
                        .HasColumnType("INTEGER");

                    b.HasKey("SessionId", "GuestId");

                    b.ToTable("AudienceJoins");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Live.AudienceSession", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long?>("EndedAt")
                        .HasColumnType("INTEGER");

                    b.Property<long?>("JoinSlideFirstShownAt")
                        .HasColumnType("INTEGER");

                    b.Property<int>("PeakJoined")
                        .HasColumnType("INTEGER");

                    b.Property<long>("StartedAt")
                        .HasColumnType("INTEGER");

                    b.HasKey("Id");

                    b.HasIndex("DeckId")
                        .IsUnique()
                        .HasDatabaseName("IX_AudienceSessions_DeckId_Open")
                        .HasFilter("\"EndedAt\" IS NULL");

                    b.HasIndex("DeckId", "StartedAt");

                    b.ToTable("AudienceSessions");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.LiveSpeech.Data.CaptionDeliveryRow", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<string>("Lang")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<Guid>("LineId")
                        .HasColumnType("TEXT");

                    b.Property<string>("Outcome")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<int>("SendMs")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Text")
                        .HasColumnType("TEXT");

                    b.Property<string>("TranslateModelId")
                        .HasColumnType("TEXT");

                    b.Property<int>("TranslateMs")
                        .HasColumnType("INTEGER");

                    b.HasKey("Id");

                    b.HasIndex("LineId");

                    b.ToTable("CaptionDeliveries", null, t =>
                        {
                            t.HasCheckConstraint("CK_CaptionDeliveries_Outcome", "\"Outcome\" IN ('Translated', 'NotSupported', 'TimedOut', 'Unreachable', 'NotConfigured')");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.LiveSpeech.Data.CaptionLineRow", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<string>("CleanedText")
                        .HasColumnType("TEXT");

                    b.Property<string>("CleanupModelId")
                        .HasColumnType("TEXT");

                    b.Property<int>("CleanupMs")
                        .HasColumnType("INTEGER");

                    b.Property<string>("CleanupOutcome")
                        .HasColumnType("TEXT");

                    b.Property<double>("Confidence")
                        .HasColumnType("REAL");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long>("HeardAtMs")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Lang")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long?>("LogClearedAt")
                        .HasColumnType("INTEGER");

                    b.Property<bool>("Logged")
                        .HasColumnType("INTEGER");

                    b.Property<long>("ReceivedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("RevisedText")
                        .HasColumnType("TEXT");

                    b.Property<Guid>("RunId")
                        .HasColumnType("TEXT");

                    b.Property<int>("Seq")
                        .HasColumnType("INTEGER");

                    b.Property<int>("Slide")
                        .HasColumnType("INTEGER");

                    b.Property<string>("SttModelId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<int>("SttMs")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Text")
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.HasIndex("DeckId");

                    b.HasIndex("Logged", "RunId");

                    b.HasIndex("RunId", "Seq")
                        .IsUnique();

                    b.ToTable("CaptionLines", null, t =>
                        {
                            t.HasCheckConstraint("CK_CaptionLines_CleanupOutcome", "\"CleanupOutcome\" IS NULL OR \"CleanupOutcome\" IN ('Off', 'Cleaned', 'Unchanged', 'Empty', 'TimedOut', 'Failed')");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.LiveSpeech.Data.DeckCorrectionRow", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Heard")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Meant")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<int>("Position")
                        .HasColumnType("INTEGER");

                    b.HasKey("Id");

                    b.HasIndex("DeckId", "Position");

                    b.ToTable("DeckCorrections", (string)null);
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.LiveSpeech.Data.DevicePairingCodeRow", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<string>("CodeHash")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long>("CreatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<long?>("UsedAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid>("UserId")
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.HasIndex("CodeHash")
                        .IsUnique();

                    b.HasIndex("UserId");

                    b.ToTable("DevicePairingCodes", (string)null);
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.LiveSpeech.Data.SpeechModelRow", b =>
                {
                    b.Property<string>("Id")
                        .HasColumnType("TEXT");

                    b.Property<bool>("Active")
                        .HasColumnType("INTEGER");

                    b.Property<long>("AddedAt")
                        .HasColumnType("INTEGER");

                    b.Property<long>("Bytes")
                        .HasColumnType("INTEGER");

                    b.Property<long>("ChangedAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid?>("ChangedByUserId")
                        .HasColumnType("TEXT");

                    b.Property<string>("Engine")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("FilesJson")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("LanguagesJson")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Licence")
                        .HasColumnType("TEXT");

                    b.Property<string>("ModelType")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Purpose")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long?>("RemovedAt")
                        .HasColumnType("INTEGER");

                    b.HasKey("Id");

                    b.HasIndex("ChangedByUserId");

                    b.ToTable("SpeechModels", null, t =>
                        {
                            t.HasCheckConstraint("CK_SpeechModels_Purpose", "\"Purpose\" IN ('stt', 'vad')");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.OAuth.AgentTokenRow", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<string>("ClientId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long>("ExpiresAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid>("FamilyId")
                        .HasColumnType("TEXT");

                    b.Property<long?>("IssuedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Kind")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long?>("LastUsedAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid>("PresenterId")
                        .HasColumnType("TEXT");

                    b.Property<string>("Resource")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long?>("RevokedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Scope")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("TokenHash")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long?>("UsedAt")
                        .HasColumnType("INTEGER");

                    b.HasKey("Id");

                    b.HasIndex("FamilyId");

                    b.HasIndex("TokenHash")
                        .IsUnique();

                    b.ToTable("AgentTokens");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.OAuth.OAuthClientRow", b =>
                {
                    b.Property<string>("ClientId")
                        .HasColumnType("TEXT");

                    b.Property<string>("ClientName")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long>("CreatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("RedirectUrisJson")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.HasKey("ClientId");

                    b.ToTable("OAuthClients");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.OAuth.OAuthCodeRow", b =>
                {
                    b.Property<string>("CodeHash")
                        .HasColumnType("TEXT");

                    b.Property<string>("ClientId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("CodeChallenge")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long>("ExpiresAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid>("PresenterId")
                        .HasColumnType("TEXT");

                    b.Property<long?>("RedeemedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("RedirectUri")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Resource")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Scope")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.HasKey("CodeHash");

                    b.ToTable("OAuthCodes");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.OAuth.OAuthRequestRow", b =>
                {
                    b.Property<string>("Id")
                        .HasColumnType("TEXT");

                    b.Property<string>("ClientId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("CodeChallenge")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long?>("ConsumedAt")
                        .HasColumnType("INTEGER");

                    b.Property<long>("ExpiresAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid>("PresenterId")
                        .HasColumnType("TEXT");

                    b.Property<string>("RedirectUri")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Resource")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Scope")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("State")
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.ToTable("OAuthRequests");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.OpenResponses.Data.OpenEntry", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<long>("Arrival")
                        .HasColumnType("INTEGER");

                    b.Property<string>("GuestId")
                        .IsRequired()
                        .HasMaxLength(32)
                        .HasColumnType("TEXT");

                    b.Property<long?>("HiddenAt")
                        .HasColumnType("INTEGER");

                    b.Property<int>("Position")
                        .HasColumnType("INTEGER");

                    b.Property<Guid>("RoundId")
                        .HasColumnType("TEXT");

                    b.Property<string>("Text")
                        .IsRequired()
                        .HasMaxLength(200)
                        .HasColumnType("TEXT");

                    b.Property<string>("TextKey")
                        .IsRequired()
                        .HasMaxLength(200)
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.HasIndex("RoundId", "Arrival");

                    b.HasIndex("RoundId", "TextKey");

                    b.HasIndex("RoundId", "GuestId", "Position")
                        .IsUnique();

                    b.ToTable("OpenEntries", t =>
                        {
                            t.HasCheckConstraint("CK_OpenEntries_Position", "\"Position\" >= 0");

                            t.HasCheckConstraint("CK_OpenEntries_TextKey_Length", "length(\"TextKey\") <= 200");

                            t.HasCheckConstraint("CK_OpenEntries_Text_Length", "length(\"Text\") <= 200");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.OpenResponses.Data.OpenResponse", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasMaxLength(12)
                        .HasColumnType("TEXT");

                    b.Property<string>("Kind")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<Guid>("SlideId")
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.HasIndex("DeckId");

                    b.HasIndex("SlideId")
                        .IsUnique();

                    b.ToTable("OpenResponses", t =>
                        {
                            t.HasCheckConstraint("CK_OpenResponses_Kind", "\"Kind\" IN ('WordCloud', 'OpenText')");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.OpenResponses.Data.OpenRound", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<long?>("ClosedAt")
                        .HasColumnType("INTEGER");

                    b.Property<int>("Number")
                        .HasColumnType("INTEGER");

                    b.Property<Guid>("OpenResponseId")
                        .HasColumnType("TEXT");

                    b.Property<long?>("OpenedAt")
                        .HasColumnType("INTEGER");

                    b.Property<long?>("RevealedAt")
                        .HasColumnType("INTEGER");

                    b.Property<int>("Revision")
                        .HasColumnType("INTEGER");

                    b.Property<Guid>("SessionId")
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.HasIndex("SessionId");

                    b.HasIndex("OpenResponseId", "SessionId", "Number")
                        .IsUnique();

                    b.ToTable("OpenRounds", t =>
                        {
                            t.HasCheckConstraint("CK_OpenRounds_Number", "\"Number\" >= 1");

                            t.HasCheckConstraint("CK_OpenRounds_Revision", "\"Revision\" >= 0");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Pages.Data.PageRecord", b =>
                {
                    b.Property<string>("Id")
                        .HasMaxLength(15)
                        .HasColumnType("TEXT");

                    b.Property<long>("CreatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<long?>("DeletedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Name")
                        .IsRequired()
                        .HasMaxLength(80)
                        .HasColumnType("TEXT");

                    b.Property<Guid>("OwnerId")
                        .HasColumnType("TEXT");

                    b.Property<string>("Purpose")
                        .IsRequired()
                        .HasMaxLength(160)
                        .HasColumnType("TEXT");

                    b.Property<long>("Revision")
                        .HasColumnType("INTEGER");

                    b.Property<string>("ShortName")
                        .IsRequired()
                        .HasMaxLength(40)
                        .HasColumnType("TEXT");

                    b.Property<string>("Text")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long>("UpdatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("UpdatedByName")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("UpdatedVia")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Visibility")
                        .IsRequired()
                        .HasMaxLength(16)
                        .HasColumnType("TEXT");

                    b.Property<long?>("VisibilityChangedAt")
                        .HasColumnType("INTEGER");

                    b.HasKey("Id");

                    b.HasIndex("OwnerId");

                    b.HasIndex("OwnerId", "ShortName")
                        .IsUnique()
                        .HasDatabaseName("IX_Pages_OwnerId_ShortName")
                        .HasFilter("\"DeletedAt\" IS NULL");

                    b.ToTable("Pages", t =>
                        {
                            t.HasCheckConstraint("CK_Pages_Name_Length", "length(\"Name\") BETWEEN 1 AND 80");

                            t.HasCheckConstraint("CK_Pages_Purpose_Length", "length(\"Purpose\") BETWEEN 1 AND 160");

                            t.HasCheckConstraint("CK_Pages_ShortName_Length", "length(\"ShortName\") BETWEEN 2 AND 40");

                            t.HasCheckConstraint("CK_Pages_Text_Length", "length(\"Text\") BETWEEN 1 AND 50000");

                            t.HasCheckConstraint("CK_Pages_UpdatedVia", "\"UpdatedVia\" IN ('Web', 'Mcp')");

                            t.HasCheckConstraint("CK_Pages_Visibility", "\"Visibility\" IN ('Private', 'Public')");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Playbooks.Data.PlaybookPartRecord", b =>
                {
                    b.Property<string>("PlaybookId")
                        .HasMaxLength(16)
                        .HasColumnType("TEXT");

                    b.Property<int>("Position")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Kind")
                        .IsRequired()
                        .HasMaxLength(16)
                        .HasColumnType("TEXT");

                    b.Property<string>("PageId")
                        .HasMaxLength(15)
                        .HasColumnType("TEXT");

                    b.Property<string>("PageName")
                        .HasMaxLength(80)
                        .HasColumnType("TEXT");

                    b.HasKey("PlaybookId", "Position");

                    b.HasIndex("PageId");

                    b.HasIndex("PlaybookId")
                        .IsUnique()
                        .HasDatabaseName("IX_PlaybookParts_PlaybookId_Prompt")
                        .HasFilter("\"Kind\" = 'Prompt'");

                    b.ToTable("PlaybookParts", t =>
                        {
                            t.HasCheckConstraint("CK_PlaybookParts_Kind", "\"Kind\" IN ('Page', 'Prompt')");

                            t.HasCheckConstraint("CK_PlaybookParts_KindPage", "(\"Kind\" = 'Prompt') = (\"PageId\" IS NULL)");

                            t.HasCheckConstraint("CK_PlaybookParts_Position", "\"Position\" BETWEEN 0 AND 19");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Playbooks.Data.PlaybookRecord", b =>
                {
                    b.Property<string>("Id")
                        .HasMaxLength(16)
                        .HasColumnType("TEXT");

                    b.Property<string>("Access")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long>("CreatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<long?>("DeletedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("InputsJson")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Name")
                        .IsRequired()
                        .HasMaxLength(80)
                        .HasColumnType("TEXT");

                    b.Property<Guid>("OwnerId")
                        .HasColumnType("TEXT");

                    b.Property<string>("Prompt")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Purpose")
                        .IsRequired()
                        .HasMaxLength(160)
                        .HasColumnType("TEXT");

                    b.Property<long>("Revision")
                        .HasColumnType("INTEGER");

                    b.Property<string>("ShortName")
                        .IsRequired()
                        .HasMaxLength(40)
                        .HasColumnType("TEXT");

                    b.Property<string>("TemplateRef")
                        .HasColumnType("TEXT");

                    b.Property<long>("UpdatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("UpdatedByName")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("UpdatedVia")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Visibility")
                        .IsRequired()
                        .HasMaxLength(16)
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.HasIndex("OwnerId");

                    b.HasIndex("OwnerId", "ShortName")
                        .IsUnique()
                        .HasDatabaseName("IX_Playbooks_OwnerId_ShortName")
                        .HasFilter("\"DeletedAt\" IS NULL");

                    b.ToTable("Playbooks", t =>
                        {
                            t.HasCheckConstraint("CK_Playbooks_Access", "\"Access\" IN ('Private', 'Link', 'Named')");

                            t.HasCheckConstraint("CK_Playbooks_Name_Length", "length(\"Name\") BETWEEN 1 AND 80");

                            t.HasCheckConstraint("CK_Playbooks_Prompt_Length", "length(\"Prompt\") BETWEEN 0 AND 50000");

                            t.HasCheckConstraint("CK_Playbooks_Purpose_Length", "length(\"Purpose\") BETWEEN 1 AND 160");

                            t.HasCheckConstraint("CK_Playbooks_ShortName_Length", "length(\"ShortName\") BETWEEN 2 AND 40");

                            t.HasCheckConstraint("CK_Playbooks_UpdatedVia", "\"UpdatedVia\" IN ('Web', 'Mcp')");

                            t.HasCheckConstraint("CK_Playbooks_Visibility", "\"Visibility\" IN ('Private', 'Public')");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Playbooks.Data.PlaybookViewer", b =>
                {
                    b.Property<string>("PlaybookId")
                        .HasColumnType("TEXT");

                    b.Property<string>("Email")
                        .HasColumnType("TEXT");

                    b.HasKey("PlaybookId", "Email");

                    b.ToTable("PlaybookViewers");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Playbooks.Data.PlaybookVisibilityChange", b =>
                {
                    b.Property<string>("PlaybookId")
                        .HasMaxLength(16)
                        .HasColumnType("TEXT");

                    b.Property<long?>("DismissedAt")
                        .HasColumnType("INTEGER");

                    b.Property<int>("NamedCount")
                        .HasColumnType("INTEGER");

                    b.Property<Guid>("OwnerId")
                        .HasColumnType("TEXT");

                    b.Property<string>("WasAccess")
                        .IsRequired()
                        .HasMaxLength(16)
                        .HasColumnType("TEXT");

                    b.HasKey("PlaybookId");

                    b.HasIndex("OwnerId");

                    b.ToTable("PlaybookVisibilityChanges", t =>
                        {
                            t.HasCheckConstraint("CK_PlaybookVisibilityChanges_WasAccess", "\"WasAccess\" IN ('Link', 'Named')");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Polls.Data.Poll", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<string>("Answers")
                        .IsRequired()
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT")
                        .HasDefaultValue("Choice");

                    b.Property<int?>("Correct")
                        .HasColumnType("INTEGER");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Kind")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<int?>("Max")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Opens")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Pick")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Privacy")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Results")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<Guid?>("SlideId")
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.HasIndex("DeckId")
                        .IsUnique()
                        .HasDatabaseName("IX_Polls_DeckId_Qa")
                        .HasFilter("\"Kind\" = 'Qa'");

                    b.HasIndex("SlideId")
                        .IsUnique()
                        .HasFilter("\"SlideId\" IS NOT NULL");

                    b.HasIndex(new[] { "DeckId" }, "IX_Polls_DeckId");

                    b.ToTable("Polls", t =>
                        {
                            t.HasCheckConstraint("CK_Polls_Kind_SlideId", "(\"Kind\" = 'Slide' AND \"SlideId\" IS NOT NULL) OR (\"Kind\" = 'Qa' AND \"SlideId\" IS NULL)");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Polls.Data.PollAnswer", b =>
                {
                    b.Property<Guid>("RoundId")
                        .HasColumnType("TEXT");

                    b.Property<string>("GuestId")
                        .HasColumnType("TEXT");

                    b.PrimitiveCollection<string>("Picks")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<int>("Revision")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Text")
                        .HasMaxLength(200)
                        .HasColumnType("TEXT");

                    b.Property<long>("UpdatedAt")
                        .HasColumnType("INTEGER");

                    b.HasKey("RoundId", "GuestId");

                    b.ToTable("PollAnswers", t =>
                        {
                            t.HasCheckConstraint("CK_PollAnswers_Text_Length", "\"Text\" IS NULL OR length(\"Text\") <= 200");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Polls.Data.PollOption", b =>
                {
                    b.Property<Guid>("RoundId")
                        .HasColumnType("TEXT");

                    b.Property<int>("Position")
                        .HasColumnType("INTEGER");

                    b.Property<long>("CreatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Text")
                        .IsRequired()
                        .HasMaxLength(200)
                        .HasColumnType("TEXT");

                    b.HasKey("RoundId", "Position");

                    b.ToTable("PollOptions", t =>
                        {
                            t.HasCheckConstraint("CK_PollOptions_Text_Length", "length(\"Text\") <= 200");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Polls.Data.PollRound", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<long?>("AnswerShownAt")
                        .HasColumnType("INTEGER");

                    b.Property<long?>("ClosedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Final")
                        .HasColumnType("TEXT");

                    b.Property<int?>("JoinedAtClose")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Kind")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<int>("Number")
                        .HasColumnType("INTEGER");

                    b.Property<long?>("OpenedAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid>("PollId")
                        .HasColumnType("TEXT");

                    b.Property<long?>("RevealedAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid>("SessionId")
                        .HasColumnType("TEXT");

                    b.Property<Guid?>("SlideId")
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.HasIndex("SlideId");

                    b.HasIndex("SessionId", "Kind")
                        .IsUnique()
                        .HasDatabaseName("IX_PollRounds_SessionId_Kind_Open")
                        .HasFilter("\"ClosedAt\" IS NULL");

                    b.HasIndex("PollId", "SessionId", "Number")
                        .IsUnique();

                    b.ToTable("PollRounds", t =>
                        {
                            t.HasCheckConstraint("CK_PollRounds_Kind_SlideId", "(\"Kind\" = 'Slide' AND \"SlideId\" IS NOT NULL) OR (\"Kind\" = 'Qa' AND \"SlideId\" IS NULL)");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Qa.Data.QaSettingsRow", b =>
                {
                    b.Property<string>("DeckId")
                        .HasColumnType("TEXT");

                    b.Property<bool>("Names")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Questions")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<bool>("Reactions")
                        .HasColumnType("INTEGER");

                    b.Property<bool>("Review")
                        .HasColumnType("INTEGER");

                    b.Property<string>("ShowOn")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.HasKey("DeckId");

                    b.ToTable("QaSettingsRows", t =>
                        {
                            t.HasCheckConstraint("CK_QaSettingsRows_Questions", "\"Questions\" IN ('Open', 'Closed', 'Off')");

                            t.HasCheckConstraint("CK_QaSettingsRows_ShowOn", "\"ShowOn\" IN ('AnySlide', 'QaSlide')");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Qa.Data.QaSlideSwitchRow", b =>
                {
                    b.Property<Guid>("SlideId")
                        .HasColumnType("TEXT");

                    b.Property<bool>("Questions")
                        .HasColumnType("INTEGER");

                    b.Property<bool>("Reactions")
                        .HasColumnType("INTEGER");

                    b.HasKey("SlideId");

                    b.ToTable("QaSlideSwitchRows");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Qa.Data.Question", b =>
                {
                    b.Property<Guid>("RoundId")
                        .HasColumnType("TEXT");

                    b.Property<int>("Position")
                        .HasColumnType("INTEGER");

                    b.Property<long?>("AnsweredAt")
                        .HasColumnType("INTEGER");

                    b.Property<long>("AskedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("GuestId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long?>("HiddenAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Language")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Name")
                        .HasMaxLength(30)
                        .HasColumnType("TEXT");

                    b.Property<bool>("OnScreen")
                        .HasColumnType("INTEGER");

                    b.Property<string>("State")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long?>("WithdrawnAt")
                        .HasColumnType("INTEGER");

                    b.HasKey("RoundId", "Position");

                    b.HasIndex("RoundId")
                        .IsUnique()
                        .HasDatabaseName("IX_Questions_RoundId_OnScreen")
                        .HasFilter("\"OnScreen\" = 1");

                    b.ToTable("Questions", t =>
                        {
                            t.HasCheckConstraint("CK_Questions_Name_Length", "\"Name\" IS NULL OR length(\"Name\") <= 30");

                            t.HasCheckConstraint("CK_Questions_OnScreen", "\"OnScreen\" = 0 OR (\"State\" = 'Open' AND \"HiddenAt\" IS NULL)");

                            t.HasCheckConstraint("CK_Questions_State", "\"State\" IN ('Waiting', 'Open', 'Answered')");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Qa.Data.QuestionTranslation", b =>
                {
                    b.Property<Guid>("RoundId")
                        .HasColumnType("TEXT");

                    b.Property<int>("Position")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Language")
                        .HasColumnType("TEXT");

                    b.Property<long>("CreatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("ModelId")
                        .HasColumnType("TEXT");

                    b.Property<int?>("Ms")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Outcome")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Text")
                        .HasColumnType("TEXT");

                    b.HasKey("RoundId", "Position", "Language");

                    b.ToTable("QuestionTranslations", t =>
                        {
                            t.HasCheckConstraint("CK_QuestionTranslations_Outcome", "\"Outcome\" IN ('Translated', 'Failed')");

                            t.HasCheckConstraint("CK_QuestionTranslations_Text", "(\"Outcome\" = 'Translated' AND \"Text\" IS NOT NULL) OR (\"Outcome\" <> 'Translated' AND \"Text\" IS NULL)");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Qa.Data.ReactionGuest", b =>
                {
                    b.Property<Guid>("SessionId")
                        .HasColumnType("TEXT");

                    b.Property<string>("GuestId")
                        .HasColumnType("TEXT");

                    b.HasKey("SessionId", "GuestId");

                    b.ToTable("ReactionGuests");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Qa.Data.ReactionTotal", b =>
                {
                    b.Property<Guid>("SessionId")
                        .HasColumnType("TEXT");

                    b.Property<Guid>("SlideId")
                        .HasColumnType("TEXT");

                    b.Property<string>("Emoji")
                        .HasColumnType("TEXT");

                    b.Property<int>("Count")
                        .HasColumnType("INTEGER");

                    b.HasKey("SessionId", "SlideId", "Emoji");

                    b.HasIndex("SlideId");

                    b.ToTable("ReactionTotals", t =>
                        {
                            t.HasCheckConstraint("CK_ReactionTotals_Count", "\"Count\" >= 0");

                            t.HasCheckConstraint("CK_ReactionTotals_Emoji", "\"Emoji\" IN ('ThumbsUp', 'Heart', 'Laugh', 'Wow', 'Clap')");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Sharing.DeckViewer", b =>
                {
                    b.Property<string>("DeckId")
                        .HasColumnType("TEXT");

                    b.Property<string>("Email")
                        .HasColumnType("TEXT");

                    b.Property<int>("Access")
                        .HasColumnType("INTEGER");

                    b.HasKey("DeckId", "Email");

                    b.ToTable("DeckViewers");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Sharing.Email.EmailSuppression", b =>
                {
                    b.Property<string>("Email")
                        .HasColumnType("TEXT");

                    b.Property<long>("At")
                        .HasColumnType("INTEGER");

                    b.HasKey("Email");

                    b.ToTable("EmailSuppressions");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Sharing.Email.ShareEmailRow", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("RecipientEmail")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long>("SentAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid>("SharerId")
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.HasIndex("RecipientEmail", "SentAt");

                    b.ToTable("ShareEmails");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Sharing.Limits.ShareRecipientRow", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<long>("AddedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Email")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<Guid>("SharerId")
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.HasIndex("SharerId", "AddedAt");

                    b.ToTable("ShareRecipients");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Slides.Slide", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<bool>("DeepDive")
                        .HasColumnType("INTEGER");

                    b.Property<long?>("DeletedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Layout")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Notes")
                        .HasColumnType("TEXT");

                    b.Property<int?>("Part")
                        .HasColumnType("INTEGER");

                    b.Property<int>("Position")
                        .HasColumnType("INTEGER");

                    b.Property<long>("Revision")
                        .HasColumnType("INTEGER");

                    b.Property<string>("SlotsJson")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<int>("Steps")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Surface")
                        .HasColumnType("TEXT");

                    b.Property<string>("TranslationsJson")
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.HasIndex("DeckId", "Position");

                    b.ToTable("Slides");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Templates.Data.TemplateAsset", b =>
                {
                    b.Property<string>("TemplateId")
                        .HasColumnType("TEXT");

                    b.Property<string>("Id")
                        .HasMaxLength(32)
                        .HasColumnType("TEXT");

                    b.Property<long>("Bytes")
                        .HasColumnType("INTEGER");

                    b.Property<string>("ContentType")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long>("CreatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("FileName")
                        .IsRequired()
                        .HasMaxLength(120)
                        .HasColumnType("TEXT");

                    b.Property<string>("Kind")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("MetaJson")
                        .HasColumnType("TEXT");

                    b.Property<bool>("RightsConfirmed")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Sha256")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.HasKey("TemplateId", "Id");

                    b.ToTable("TemplateAssets", t =>
                        {
                            t.HasCheckConstraint("CK_TemplateAssets_FileName_Length", "length(\"FileName\") <= 120");

                            t.HasCheckConstraint("CK_TemplateAssets_Kind", "\"Kind\" IN ('font', 'logo', 'art', 'layout')");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Templates.Data.TemplateRecord", b =>
                {
                    b.Property<string>("Id")
                        .HasMaxLength(16)
                        .HasColumnType("TEXT");

                    b.Property<string>("Access")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long?>("ArchivedAt")
                        .HasColumnType("INTEGER");

                    b.Property<long>("CreatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("Name")
                        .IsRequired()
                        .HasMaxLength(60)
                        .HasColumnType("TEXT");

                    b.Property<Guid>("OwnerId")
                        .HasColumnType("TEXT");

                    b.Property<long>("Revision")
                        .HasColumnType("INTEGER");

                    b.Property<long>("UpdatedAt")
                        .HasColumnType("INTEGER");

                    b.HasKey("Id");

                    b.HasIndex("OwnerId");

                    b.ToTable("Templates", t =>
                        {
                            t.HasCheckConstraint("CK_Templates_Access", "\"Access\" IN ('Private', 'Link', 'Named')");

                            t.HasCheckConstraint("CK_Templates_Name_Length", "length(\"Name\") <= 60");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Templates.Data.TemplateUpload", b =>
                {
                    b.Property<string>("TokenHash")
                        .HasColumnType("TEXT");

                    b.Property<long>("ExpiresAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("FileName")
                        .IsRequired()
                        .HasMaxLength(120)
                        .HasColumnType("TEXT");

                    b.Property<string>("Kind")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<bool>("RightsConfirmed")
                        .HasColumnType("INTEGER");

                    b.Property<string>("TemplateId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long?>("UsedAt")
                        .HasColumnType("INTEGER");

                    b.HasKey("TokenHash");

                    b.HasIndex("TemplateId");

                    b.ToTable("TemplateUploads", t =>
                        {
                            t.HasCheckConstraint("CK_TemplateUploads_FileName_Length", "length(\"FileName\") <= 120");

                            t.HasCheckConstraint("CK_TemplateUploads_Kind", "\"Kind\" IN ('font', 'logo', 'art', 'layout')");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Templates.Data.TemplateVersion", b =>
                {
                    b.Property<string>("TemplateId")
                        .HasColumnType("TEXT");

                    b.Property<int>("Version")
                        .HasColumnType("INTEGER");

                    b.Property<string>("FitWidthsJson")
                        .HasColumnType("TEXT");

                    b.Property<string>("ManifestJson")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long?>("PublishedAt")
                        .HasColumnType("INTEGER");

                    b.HasKey("TemplateId", "Version");

                    b.ToTable("TemplateVersions", t =>
                        {
                            t.HasCheckConstraint("CK_TemplateVersions_Version", "\"Version\" >= 0");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Templates.Data.TemplateViewer", b =>
                {
                    b.Property<string>("TemplateId")
                        .HasColumnType("TEXT");

                    b.Property<string>("Email")
                        .HasColumnType("TEXT");

                    b.HasKey("TemplateId", "Email");

                    b.ToTable("TemplateViewers");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.TranslationEngine.Data.TranslationDebugSettingsRow", b =>
                {
                    b.Property<int>("Id")
                        .HasColumnType("INTEGER");

                    b.Property<bool>("CaptionDebug")
                        .HasColumnType("INTEGER");

                    b.Property<long>("ChangedAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid?>("ChangedByUserId")
                        .HasColumnType("TEXT");

                    b.Property<bool>("TranslationLog")
                        .HasColumnType("INTEGER");

                    b.HasKey("Id");

                    b.HasIndex("ChangedByUserId");

                    b.ToTable("TranslationDebugSettings", null, t =>
                        {
                            t.HasCheckConstraint("CK_TranslationDebugSettings_Single", "\"Id\" = 1");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.TranslationEngine.Data.TranslationEngineSettingsRow", b =>
                {
                    b.Property<int>("Id")
                        .HasColumnType("INTEGER");

                    b.Property<long>("ChangedAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid?>("ChangedByUserId")
                        .HasColumnType("TEXT");

                    b.Property<string>("DefaultModelId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.HasKey("Id");

                    b.HasIndex("ChangedByUserId");

                    b.ToTable("TranslationEngineSettings", null, t =>
                        {
                            t.HasCheckConstraint("CK_TranslationEngineSettings_Single", "\"Id\" = 1");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.TranslationEngine.Data.TranslationHostedModelRow", b =>
                {
                    b.Property<string>("Id")
                        .HasMaxLength(120)
                        .HasColumnType("TEXT");

                    b.Property<long>("CreatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid?>("CreatedByUserId")
                        .HasColumnType("TEXT");

                    b.Property<bool>("DenyDataCollection")
                        .HasColumnType("INTEGER");

                    b.Property<string>("DisplayName")
                        .IsRequired()
                        .HasMaxLength(60)
                        .HasColumnType("TEXT");

                    b.Property<string>("LanguagesJson")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<int>("Parallel")
                        .HasColumnType("INTEGER");

                    b.Property<bool>("ReasoningOff")
                        .HasColumnType("INTEGER");

                    b.Property<string>("RemoteModel")
                        .IsRequired()
                        .HasMaxLength(200)
                        .HasColumnType("TEXT");

                    b.Property<long?>("RemovedAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid?>("RemovedByUserId")
                        .HasColumnType("TEXT");

                    b.Property<int>("TimeoutMs")
                        .HasColumnType("INTEGER");

                    b.HasKey("Id");

                    b.HasIndex("CreatedByUserId");

                    b.HasIndex("RemoteModel")
                        .IsUnique()
                        .HasDatabaseName("IX_TranslationHostedModels_RemoteModel_Live")
                        .HasFilter("\"RemovedAt\" IS NULL");

                    b.HasIndex("RemovedByUserId");

                    b.ToTable("TranslationHostedModels", (string)null);
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.TranslationEngine.Data.TranslationPairOverrideRow", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("TEXT");

                    b.Property<long>("ChangedAt")
                        .HasColumnType("INTEGER");

                    b.Property<Guid?>("ChangedByUserId")
                        .HasColumnType("TEXT");

                    b.Property<long>("CreatedAt")
                        .HasColumnType("INTEGER");

                    b.Property<string>("LangA")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("LangB")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("ModelId")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<long?>("RemovedAt")
                        .HasColumnType("INTEGER");

                    b.HasKey("Id");

                    b.HasIndex("ChangedByUserId");

                    b.HasIndex("LangA", "LangB")
                        .IsUnique()
                        .HasDatabaseName("IX_TranslationPairOverrides_Pair_Live")
                        .HasFilter("\"RemovedAt\" IS NULL");

                    b.ToTable("TranslationPairOverrides", null, t =>
                        {
                            t.HasCheckConstraint("CK_TranslationPairOverrides_Pair_Order", "\"LangA\" < \"LangB\"");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Translations.Data.DeckTranslationSettingsRow", b =>
                {
                    b.Property<string>("DeckId")
                        .HasColumnType("TEXT");

                    b.Property<bool>("Enabled")
                        .HasColumnType("INTEGER");

                    b.Property<string>("LanguagesJson")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.Property<string>("Primary")
                        .IsRequired()
                        .HasColumnType("TEXT");

                    b.HasKey("DeckId");

                    b.ToTable("DeckTranslationSettings");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Activity.ActivityEntryRow", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Decks.Deck", null)
                        .WithMany()
                        .HasForeignKey("DeckId")
                        .OnDelete(DeleteBehavior.Cascade)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Decks.Deck", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Accounts.User", null)
                        .WithMany()
                        .HasForeignKey("OwnerId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.DeviceSessions.Data.DeviceSession", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Accounts.User", null)
                        .WithMany()
                        .HasForeignKey("UserId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.DeviceSessions.Data.DeviceSignInCode", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Accounts.User", null)
                        .WithMany()
                        .HasForeignKey("UserId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Images.DeckImage", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Decks.Deck", null)
                        .WithMany()
                        .HasForeignKey("DeckId")
                        .OnDelete(DeleteBehavior.Cascade)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Live.AudienceJoin", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Live.AudienceSession", null)
                        .WithMany()
                        .HasForeignKey("SessionId")
                        .OnDelete(DeleteBehavior.Cascade)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Live.AudienceSession", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Decks.Deck", null)
                        .WithMany()
                        .HasForeignKey("DeckId")
                        .OnDelete(DeleteBehavior.Cascade)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.LiveSpeech.Data.CaptionDeliveryRow", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.LiveSpeech.Data.CaptionLineRow", null)
                        .WithMany()
                        .HasForeignKey("LineId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.LiveSpeech.Data.CaptionLineRow", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Decks.Deck", null)
                        .WithMany()
                        .HasForeignKey("DeckId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.LiveSpeech.Data.DeckCorrectionRow", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Decks.Deck", null)
                        .WithMany()
                        .HasForeignKey("DeckId")
                        .OnDelete(DeleteBehavior.Cascade)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.LiveSpeech.Data.DevicePairingCodeRow", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Accounts.User", null)
                        .WithMany()
                        .HasForeignKey("UserId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.LiveSpeech.Data.SpeechModelRow", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Accounts.User", null)
                        .WithMany()
                        .HasForeignKey("ChangedByUserId")
                        .OnDelete(DeleteBehavior.Restrict);
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.OpenResponses.Data.OpenEntry", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.OpenResponses.Data.OpenRound", null)
                        .WithMany()
                        .HasForeignKey("RoundId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.OpenResponses.Data.OpenResponse", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Decks.Deck", null)
                        .WithMany()
                        .HasForeignKey("DeckId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();

                    b.HasOne("SlideWorks.WebApi.Features.Slides.Slide", null)
                        .WithOne()
                        .HasForeignKey("SlideWorks.WebApi.Features.OpenResponses.Data.OpenResponse", "SlideId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.OpenResponses.Data.OpenRound", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.OpenResponses.Data.OpenResponse", null)
                        .WithMany()
                        .HasForeignKey("OpenResponseId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();

                    b.HasOne("SlideWorks.WebApi.Features.Live.AudienceSession", null)
                        .WithMany()
                        .HasForeignKey("SessionId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Pages.Data.PageRecord", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Accounts.User", null)
                        .WithMany()
                        .HasForeignKey("OwnerId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Playbooks.Data.PlaybookPartRecord", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Pages.Data.PageRecord", null)
                        .WithMany()
                        .HasForeignKey("PageId")
                        .OnDelete(DeleteBehavior.Restrict);

                    b.HasOne("SlideWorks.WebApi.Features.Playbooks.Data.PlaybookRecord", null)
                        .WithMany()
                        .HasForeignKey("PlaybookId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Playbooks.Data.PlaybookRecord", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Accounts.User", null)
                        .WithMany()
                        .HasForeignKey("OwnerId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Playbooks.Data.PlaybookViewer", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Playbooks.Data.PlaybookRecord", null)
                        .WithMany()
                        .HasForeignKey("PlaybookId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Playbooks.Data.PlaybookVisibilityChange", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Accounts.User", null)
                        .WithMany()
                        .HasForeignKey("OwnerId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();

                    b.HasOne("SlideWorks.WebApi.Features.Playbooks.Data.PlaybookRecord", null)
                        .WithMany()
                        .HasForeignKey("PlaybookId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Polls.Data.Poll", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Decks.Deck", null)
                        .WithMany()
                        .HasForeignKey("DeckId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();

                    b.HasOne("SlideWorks.WebApi.Features.Slides.Slide", null)
                        .WithOne()
                        .HasForeignKey("SlideWorks.WebApi.Features.Polls.Data.Poll", "SlideId")
                        .OnDelete(DeleteBehavior.Restrict);
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Polls.Data.PollAnswer", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Polls.Data.PollRound", null)
                        .WithMany()
                        .HasForeignKey("RoundId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Polls.Data.PollOption", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Polls.Data.PollRound", null)
                        .WithMany()
                        .HasForeignKey("RoundId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Polls.Data.PollRound", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Polls.Data.Poll", null)
                        .WithMany()
                        .HasForeignKey("PollId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();

                    b.HasOne("SlideWorks.WebApi.Features.Live.AudienceSession", null)
                        .WithMany()
                        .HasForeignKey("SessionId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();

                    b.HasOne("SlideWorks.WebApi.Features.Slides.Slide", null)
                        .WithMany()
                        .HasForeignKey("SlideId")
                        .OnDelete(DeleteBehavior.Restrict);
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Qa.Data.QaSettingsRow", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Decks.Deck", null)
                        .WithOne()
                        .HasForeignKey("SlideWorks.WebApi.Features.Qa.Data.QaSettingsRow", "DeckId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Qa.Data.QaSlideSwitchRow", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Slides.Slide", null)
                        .WithOne()
                        .HasForeignKey("SlideWorks.WebApi.Features.Qa.Data.QaSlideSwitchRow", "SlideId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Qa.Data.Question", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Polls.Data.PollOption", null)
                        .WithOne()
                        .HasForeignKey("SlideWorks.WebApi.Features.Qa.Data.Question", "RoundId", "Position")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Qa.Data.QuestionTranslation", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Qa.Data.Question", null)
                        .WithMany()
                        .HasForeignKey("RoundId", "Position")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Qa.Data.ReactionGuest", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Live.AudienceSession", null)
                        .WithMany()
                        .HasForeignKey("SessionId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Qa.Data.ReactionTotal", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Live.AudienceSession", null)
                        .WithMany()
                        .HasForeignKey("SessionId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();

                    b.HasOne("SlideWorks.WebApi.Features.Slides.Slide", null)
                        .WithMany()
                        .HasForeignKey("SlideId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Sharing.DeckViewer", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Decks.Deck", null)
                        .WithMany()
                        .HasForeignKey("DeckId")
                        .OnDelete(DeleteBehavior.Cascade)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Slides.Slide", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Decks.Deck", null)
                        .WithMany()
                        .HasForeignKey("DeckId")
                        .OnDelete(DeleteBehavior.Cascade)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Templates.Data.TemplateAsset", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Templates.Data.TemplateRecord", null)
                        .WithMany()
                        .HasForeignKey("TemplateId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Templates.Data.TemplateRecord", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Accounts.User", null)
                        .WithMany()
                        .HasForeignKey("OwnerId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Templates.Data.TemplateUpload", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Templates.Data.TemplateRecord", null)
                        .WithMany()
                        .HasForeignKey("TemplateId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Templates.Data.TemplateVersion", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Templates.Data.TemplateRecord", null)
                        .WithMany()
                        .HasForeignKey("TemplateId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Templates.Data.TemplateViewer", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Templates.Data.TemplateRecord", null)
                        .WithMany()
                        .HasForeignKey("TemplateId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.TranslationEngine.Data.TranslationDebugSettingsRow", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Accounts.User", null)
                        .WithMany()
                        .HasForeignKey("ChangedByUserId")
                        .OnDelete(DeleteBehavior.Restrict);
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.TranslationEngine.Data.TranslationEngineSettingsRow", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Accounts.User", null)
                        .WithMany()
                        .HasForeignKey("ChangedByUserId")
                        .OnDelete(DeleteBehavior.Restrict);
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.TranslationEngine.Data.TranslationHostedModelRow", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Accounts.User", null)
                        .WithMany()
                        .HasForeignKey("CreatedByUserId")
                        .OnDelete(DeleteBehavior.Restrict);

                    b.HasOne("SlideWorks.WebApi.Features.Accounts.User", null)
                        .WithMany()
                        .HasForeignKey("RemovedByUserId")
                        .OnDelete(DeleteBehavior.Restrict);
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.TranslationEngine.Data.TranslationPairOverrideRow", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Accounts.User", null)
                        .WithMany()
                        .HasForeignKey("ChangedByUserId")
                        .OnDelete(DeleteBehavior.Restrict);
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Translations.Data.DeckTranslationSettingsRow", b =>
                {
                    b.HasOne("SlideWorks.WebApi.Features.Decks.Deck", null)
                        .WithOne()
                        .HasForeignKey("SlideWorks.WebApi.Features.Translations.Data.DeckTranslationSettingsRow", "DeckId")
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired();
                });
#pragma warning restore 612, 618
        }
    }
}
