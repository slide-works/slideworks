using System;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;
using SlideWorks.WebApi.Data;

#nullable disable

namespace SlideWorks.WebApi.Migrations.Postgres
{
    [DbContext(typeof(PostgresAppDbContext))]
    [Migration("20261223043851_AddDeckDeletion")]
    partial class AddDeckDeletion
    {
        protected override void BuildTargetModel(ModelBuilder modelBuilder)
        {
#pragma warning disable 612, 618
            modelBuilder
                .HasAnnotation("ProductVersion", "10.0.15")
                .HasAnnotation("Relational:MaxIdentifierLength", 63);

            NpgsqlModelBuilderExtensions.UseIdentityByDefaultColumns(modelBuilder);

            modelBuilder.Entity("Microsoft.AspNetCore.DataProtection.EntityFrameworkCore.DataProtectionKey", b =>
                {
                    b.Property<int>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("integer");

                    NpgsqlPropertyBuilderExtensions.UseIdentityByDefaultColumn(b.Property<int>("Id"));

                    b.Property<string>("FriendlyName")
                        .HasColumnType("text");

                    b.Property<string>("Xml")
                        .HasColumnType("text");

                    b.HasKey("Id");

                    b.ToTable("DataProtectionKeys");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Accounts.User", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("uuid");

                    b.Property<string>("Access")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("AccessChangedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid?>("AccessChangedBy")
                        .HasColumnType("uuid");

                    b.Property<string>("AvatarColour")
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("CreatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("Email")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("GoogleSubject")
                        .HasColumnType("text");

                    b.Property<bool>("IsAdmin")
                        .HasColumnType("boolean");

                    b.Property<string>("Name")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<bool>("NameSetByPerson")
                        .HasColumnType("boolean");

                    b.Property<string>("PhotoContentType")
                        .HasColumnType("text");

                    b.Property<string>("PhotoId")
                        .HasColumnType("text");

                    b.Property<string>("PictureUrl")
                        .HasColumnType("text");

                    b.Property<string>("TimeZone")
                        .HasColumnType("text");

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
                        .HasColumnType("bigint");

                    NpgsqlPropertyBuilderExtensions.UseIdentityByDefaultColumn(b.Property<long>("Id"));

                    b.Property<string>("ActorKind")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("ActorName")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<Guid?>("ActorUserId")
                        .HasColumnType("uuid");

                    b.Property<DateTimeOffset>("At")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("character varying(12)");

                    b.Property<string>("Summary")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Tool")
                        .HasColumnType("text");

                    b.Property<string>("Via")
                        .IsRequired()
                        .HasColumnType("text");

                    b.HasKey("Id");

                    b.HasIndex("DeckId", "At");

                    b.ToTable("ActivityEntries");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Decks.Deck", b =>
                {
                    b.Property<string>("Id")
                        .HasMaxLength(12)
                        .HasColumnType("character varying(12)");

                    b.Property<string>("Author")
                        .HasColumnType("text");

                    b.Property<string>("ChromeJson")
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("CreatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<DateTimeOffset?>("DeletedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<bool>("Draft")
                        .HasColumnType("boolean");

                    b.Property<string>("JoinCode")
                        .IsRequired()
                        .HasMaxLength(6)
                        .HasColumnType("character varying(6)");

                    b.Property<string>("LogoImageId")
                        .HasColumnType("text");

                    b.Property<Guid>("OwnerId")
                        .HasColumnType("uuid");

                    b.Property<string>("Palette")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("PaletteTokensJson")
                        .HasColumnType("text");

                    b.Property<string>("PartsJson")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<long>("Revision")
                        .HasColumnType("bigint");

                    b.Property<string>("Sharing")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Slug")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Subtitle")
                        .HasColumnType("text");

                    b.Property<int?>("TalkMinutes")
                        .HasColumnType("integer");

                    b.Property<string>("Template")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<int?>("TemplateVersion")
                        .HasColumnType("integer");

                    b.Property<string>("Title")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("UpdatedAt")
                        .HasColumnType("timestamp with time zone");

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
                        .HasColumnType("uuid");

                    b.Property<DateTimeOffset>("CreatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("DeviceName")
                        .IsRequired()
                        .HasMaxLength(80)
                        .HasColumnType("character varying(80)");

                    b.Property<string>("EndReason")
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("EndedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<DateTimeOffset>("ExpiresAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<DateTimeOffset>("LastUsedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("SecretHash")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<Guid>("UserId")
                        .HasColumnType("uuid");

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
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("AccessStamp")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("Challenge")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("CreatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("DeviceName")
                        .IsRequired()
                        .HasMaxLength(80)
                        .HasColumnType("character varying(80)");

                    b.Property<DateTimeOffset?>("UsedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid>("UserId")
                        .HasColumnType("uuid");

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
                        .HasColumnType("character varying(14)");

                    b.Property<string>("ContentType")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("character varying(12)");

                    b.Property<string>("Name")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<long?>("SizeBytes")
                        .HasColumnType("bigint");

                    b.Property<string>("StoragePath")
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("UploadExpiresAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("UploadTokenHash")
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("UploadedAt")
                        .HasColumnType("timestamp with time zone");

                    b.HasKey("Id");

                    b.HasIndex("DeckId");

                    b.HasIndex("UploadTokenHash")
                        .IsUnique();

                    b.ToTable("DeckImages");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Live.AudienceJoin", b =>
                {
                    b.Property<Guid>("SessionId")
                        .HasColumnType("uuid");

                    b.Property<string>("GuestId")
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("JoinedAt")
                        .HasColumnType("timestamp with time zone");

                    b.HasKey("SessionId", "GuestId");

                    b.ToTable("AudienceJoins");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Live.AudienceSession", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("uuid");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("character varying(12)");

                    b.Property<DateTimeOffset?>("EndedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<DateTimeOffset?>("JoinSlideFirstShownAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<int>("PeakJoined")
                        .HasColumnType("integer");

                    b.Property<DateTimeOffset>("StartedAt")
                        .HasColumnType("timestamp with time zone");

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
                        .HasColumnType("uuid");

                    b.Property<string>("Lang")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<Guid>("LineId")
                        .HasColumnType("uuid");

                    b.Property<string>("Outcome")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<int>("SendMs")
                        .HasColumnType("integer");

                    b.Property<string>("Text")
                        .HasColumnType("text");

                    b.Property<string>("TranslateModelId")
                        .HasColumnType("text");

                    b.Property<int>("TranslateMs")
                        .HasColumnType("integer");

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
                        .HasColumnType("uuid");

                    b.Property<string>("CleanedText")
                        .HasColumnType("text");

                    b.Property<string>("CleanupModelId")
                        .HasColumnType("text");

                    b.Property<int>("CleanupMs")
                        .HasColumnType("integer");

                    b.Property<string>("CleanupOutcome")
                        .HasColumnType("text");

                    b.Property<double>("Confidence")
                        .HasColumnType("double precision");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("character varying(12)");

                    b.Property<long>("HeardAtMs")
                        .HasColumnType("bigint");

                    b.Property<string>("Lang")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("LogClearedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<bool>("Logged")
                        .HasColumnType("boolean");

                    b.Property<DateTimeOffset>("ReceivedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("RevisedText")
                        .HasColumnType("text");

                    b.Property<Guid>("RunId")
                        .HasColumnType("uuid");

                    b.Property<int>("Seq")
                        .HasColumnType("integer");

                    b.Property<int>("Slide")
                        .HasColumnType("integer");

                    b.Property<string>("SttModelId")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<int>("SttMs")
                        .HasColumnType("integer");

                    b.Property<string>("Text")
                        .HasColumnType("text");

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
                        .HasColumnType("uuid");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("character varying(12)");

                    b.Property<string>("Heard")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Meant")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<int>("Position")
                        .HasColumnType("integer");

                    b.HasKey("Id");

                    b.HasIndex("DeckId", "Position");

                    b.ToTable("DeckCorrections", (string)null);
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.LiveSpeech.Data.DevicePairingCodeRow", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("uuid");

                    b.Property<string>("CodeHash")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("CreatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<DateTimeOffset?>("UsedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid>("UserId")
                        .HasColumnType("uuid");

                    b.HasKey("Id");

                    b.HasIndex("CodeHash")
                        .IsUnique();

                    b.HasIndex("UserId");

                    b.ToTable("DevicePairingCodes", (string)null);
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.LiveSpeech.Data.SpeechModelRow", b =>
                {
                    b.Property<string>("Id")
                        .HasColumnType("text");

                    b.Property<bool>("Active")
                        .HasColumnType("boolean");

                    b.Property<DateTimeOffset>("AddedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<long>("Bytes")
                        .HasColumnType("bigint");

                    b.Property<DateTimeOffset>("ChangedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid?>("ChangedByUserId")
                        .HasColumnType("uuid");

                    b.Property<string>("Engine")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("FilesJson")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("LanguagesJson")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Licence")
                        .HasColumnType("text");

                    b.Property<string>("ModelType")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Purpose")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("RemovedAt")
                        .HasColumnType("timestamp with time zone");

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
                        .HasColumnType("uuid");

                    b.Property<string>("ClientId")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("ExpiresAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid>("FamilyId")
                        .HasColumnType("uuid");

                    b.Property<DateTimeOffset?>("IssuedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("Kind")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("LastUsedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid>("PresenterId")
                        .HasColumnType("uuid");

                    b.Property<string>("Resource")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("RevokedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("Scope")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("TokenHash")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("UsedAt")
                        .HasColumnType("timestamp with time zone");

                    b.HasKey("Id");

                    b.HasIndex("FamilyId");

                    b.HasIndex("TokenHash")
                        .IsUnique();

                    b.ToTable("AgentTokens");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.OAuth.OAuthClientRow", b =>
                {
                    b.Property<string>("ClientId")
                        .HasColumnType("text");

                    b.Property<string>("ClientName")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("CreatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("RedirectUrisJson")
                        .IsRequired()
                        .HasColumnType("text");

                    b.HasKey("ClientId");

                    b.ToTable("OAuthClients");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.OAuth.OAuthCodeRow", b =>
                {
                    b.Property<string>("CodeHash")
                        .HasColumnType("text");

                    b.Property<string>("ClientId")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("CodeChallenge")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("ExpiresAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid>("PresenterId")
                        .HasColumnType("uuid");

                    b.Property<DateTimeOffset?>("RedeemedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("RedirectUri")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Resource")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Scope")
                        .IsRequired()
                        .HasColumnType("text");

                    b.HasKey("CodeHash");

                    b.ToTable("OAuthCodes");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.OAuth.OAuthRequestRow", b =>
                {
                    b.Property<string>("Id")
                        .HasColumnType("text");

                    b.Property<string>("ClientId")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("CodeChallenge")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("ConsumedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<DateTimeOffset>("ExpiresAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid>("PresenterId")
                        .HasColumnType("uuid");

                    b.Property<string>("RedirectUri")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Resource")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Scope")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("State")
                        .HasColumnType("text");

                    b.HasKey("Id");

                    b.ToTable("OAuthRequests");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.OpenResponses.Data.OpenEntry", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("uuid");

                    b.Property<long>("Arrival")
                        .HasColumnType("bigint");

                    b.Property<string>("GuestId")
                        .IsRequired()
                        .HasMaxLength(32)
                        .HasColumnType("character varying(32)");

                    b.Property<DateTimeOffset?>("HiddenAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<int>("Position")
                        .HasColumnType("integer");

                    b.Property<Guid>("RoundId")
                        .HasColumnType("uuid");

                    b.Property<string>("Text")
                        .IsRequired()
                        .HasMaxLength(200)
                        .HasColumnType("character varying(200)");

                    b.Property<string>("TextKey")
                        .IsRequired()
                        .HasMaxLength(200)
                        .HasColumnType("character varying(200)");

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
                        .HasColumnType("uuid");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasMaxLength(12)
                        .HasColumnType("character varying(12)");

                    b.Property<string>("Kind")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<Guid>("SlideId")
                        .HasColumnType("uuid");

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
                        .HasColumnType("uuid");

                    b.Property<DateTimeOffset?>("ClosedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<int>("Number")
                        .HasColumnType("integer");

                    b.Property<Guid>("OpenResponseId")
                        .HasColumnType("uuid");

                    b.Property<DateTimeOffset?>("OpenedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<DateTimeOffset?>("RevealedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<int>("Revision")
                        .HasColumnType("integer");

                    b.Property<Guid>("SessionId")
                        .HasColumnType("uuid");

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
                        .HasColumnType("character varying(15)");

                    b.Property<DateTimeOffset>("CreatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<DateTimeOffset?>("DeletedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("Name")
                        .IsRequired()
                        .HasMaxLength(80)
                        .HasColumnType("character varying(80)");

                    b.Property<Guid>("OwnerId")
                        .HasColumnType("uuid");

                    b.Property<string>("Purpose")
                        .IsRequired()
                        .HasMaxLength(160)
                        .HasColumnType("character varying(160)");

                    b.Property<long>("Revision")
                        .HasColumnType("bigint");

                    b.Property<string>("ShortName")
                        .IsRequired()
                        .HasMaxLength(40)
                        .HasColumnType("character varying(40)");

                    b.Property<string>("Text")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("UpdatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("UpdatedByName")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("UpdatedVia")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Visibility")
                        .IsRequired()
                        .HasMaxLength(16)
                        .HasColumnType("character varying(16)");

                    b.Property<DateTimeOffset?>("VisibilityChangedAt")
                        .HasColumnType("timestamp with time zone");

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
                        .HasColumnType("character varying(16)");

                    b.Property<int>("Position")
                        .HasColumnType("integer");

                    b.Property<string>("Kind")
                        .IsRequired()
                        .HasMaxLength(16)
                        .HasColumnType("character varying(16)");

                    b.Property<string>("PageId")
                        .HasMaxLength(15)
                        .HasColumnType("character varying(15)");

                    b.Property<string>("PageName")
                        .HasMaxLength(80)
                        .HasColumnType("character varying(80)");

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
                        .HasColumnType("character varying(16)");

                    b.Property<string>("Access")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("CreatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<DateTimeOffset?>("DeletedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("InputsJson")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Name")
                        .IsRequired()
                        .HasMaxLength(80)
                        .HasColumnType("character varying(80)");

                    b.Property<Guid>("OwnerId")
                        .HasColumnType("uuid");

                    b.Property<string>("Prompt")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Purpose")
                        .IsRequired()
                        .HasMaxLength(160)
                        .HasColumnType("character varying(160)");

                    b.Property<long>("Revision")
                        .HasColumnType("bigint");

                    b.Property<string>("ShortName")
                        .IsRequired()
                        .HasMaxLength(40)
                        .HasColumnType("character varying(40)");

                    b.Property<string>("TemplateRef")
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("UpdatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("UpdatedByName")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("UpdatedVia")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Visibility")
                        .IsRequired()
                        .HasMaxLength(16)
                        .HasColumnType("character varying(16)");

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
                        .HasColumnType("character varying(16)");

                    b.Property<string>("Email")
                        .HasColumnType("text");

                    b.HasKey("PlaybookId", "Email");

                    b.ToTable("PlaybookViewers");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Playbooks.Data.PlaybookVisibilityChange", b =>
                {
                    b.Property<string>("PlaybookId")
                        .HasMaxLength(16)
                        .HasColumnType("character varying(16)");

                    b.Property<DateTimeOffset?>("DismissedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<int>("NamedCount")
                        .HasColumnType("integer");

                    b.Property<Guid>("OwnerId")
                        .HasColumnType("uuid");

                    b.Property<string>("WasAccess")
                        .IsRequired()
                        .HasMaxLength(16)
                        .HasColumnType("character varying(16)");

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
                        .HasColumnType("uuid");

                    b.Property<string>("Answers")
                        .IsRequired()
                        .ValueGeneratedOnAdd()
                        .HasColumnType("text")
                        .HasDefaultValue("Choice");

                    b.Property<int?>("Correct")
                        .HasColumnType("integer");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("character varying(12)");

                    b.Property<string>("Kind")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<int?>("Max")
                        .HasColumnType("integer");

                    b.Property<string>("Opens")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Pick")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Privacy")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Results")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<Guid?>("SlideId")
                        .HasColumnType("uuid");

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
                        .HasColumnType("uuid");

                    b.Property<string>("GuestId")
                        .HasColumnType("text");

                    b.PrimitiveCollection<int[]>("Picks")
                        .IsRequired()
                        .HasColumnType("integer[]");

                    b.Property<int>("Revision")
                        .HasColumnType("integer");

                    b.Property<string>("Text")
                        .HasMaxLength(200)
                        .HasColumnType("character varying(200)");

                    b.Property<DateTimeOffset>("UpdatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.HasKey("RoundId", "GuestId");

                    b.ToTable("PollAnswers", t =>
                        {
                            t.HasCheckConstraint("CK_PollAnswers_Text_Length", "\"Text\" IS NULL OR length(\"Text\") <= 200");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Polls.Data.PollOption", b =>
                {
                    b.Property<Guid>("RoundId")
                        .HasColumnType("uuid");

                    b.Property<int>("Position")
                        .HasColumnType("integer");

                    b.Property<DateTimeOffset>("CreatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("Text")
                        .IsRequired()
                        .HasMaxLength(200)
                        .HasColumnType("character varying(200)");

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
                        .HasColumnType("uuid");

                    b.Property<DateTimeOffset?>("AnswerShownAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<DateTimeOffset?>("ClosedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("Final")
                        .HasColumnType("text");

                    b.Property<int?>("JoinedAtClose")
                        .HasColumnType("integer");

                    b.Property<string>("Kind")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<int>("Number")
                        .HasColumnType("integer");

                    b.Property<DateTimeOffset?>("OpenedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid>("PollId")
                        .HasColumnType("uuid");

                    b.Property<DateTimeOffset?>("RevealedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid>("SessionId")
                        .HasColumnType("uuid");

                    b.Property<Guid?>("SlideId")
                        .HasColumnType("uuid");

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
                        .HasColumnType("character varying(12)");

                    b.Property<bool>("Names")
                        .HasColumnType("boolean");

                    b.Property<string>("Questions")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<bool>("Reactions")
                        .HasColumnType("boolean");

                    b.Property<bool>("Review")
                        .HasColumnType("boolean");

                    b.Property<string>("ShowOn")
                        .IsRequired()
                        .HasColumnType("text");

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
                        .HasColumnType("uuid");

                    b.Property<bool>("Questions")
                        .HasColumnType("boolean");

                    b.Property<bool>("Reactions")
                        .HasColumnType("boolean");

                    b.HasKey("SlideId");

                    b.ToTable("QaSlideSwitchRows");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Qa.Data.Question", b =>
                {
                    b.Property<Guid>("RoundId")
                        .HasColumnType("uuid");

                    b.Property<int>("Position")
                        .HasColumnType("integer");

                    b.Property<DateTimeOffset?>("AnsweredAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<DateTimeOffset>("AskedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("GuestId")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("HiddenAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("Language")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Name")
                        .HasMaxLength(30)
                        .HasColumnType("character varying(30)");

                    b.Property<bool>("OnScreen")
                        .HasColumnType("boolean");

                    b.Property<string>("State")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("WithdrawnAt")
                        .HasColumnType("timestamp with time zone");

                    b.HasKey("RoundId", "Position");

                    b.HasIndex("RoundId")
                        .IsUnique()
                        .HasDatabaseName("IX_Questions_RoundId_OnScreen")
                        .HasFilter("\"OnScreen\" = TRUE");

                    b.ToTable("Questions", t =>
                        {
                            t.HasCheckConstraint("CK_Questions_Name_Length", "\"Name\" IS NULL OR length(\"Name\") <= 30");

                            t.HasCheckConstraint("CK_Questions_OnScreen", "\"OnScreen\" = FALSE OR (\"State\" = 'Open' AND \"HiddenAt\" IS NULL)");

                            t.HasCheckConstraint("CK_Questions_State", "\"State\" IN ('Waiting', 'Open', 'Answered')");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Qa.Data.QuestionTranslation", b =>
                {
                    b.Property<Guid>("RoundId")
                        .HasColumnType("uuid");

                    b.Property<int>("Position")
                        .HasColumnType("integer");

                    b.Property<string>("Language")
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("CreatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("ModelId")
                        .HasColumnType("text");

                    b.Property<int?>("Ms")
                        .HasColumnType("integer");

                    b.Property<string>("Outcome")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Text")
                        .HasColumnType("text");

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
                        .HasColumnType("uuid");

                    b.Property<string>("GuestId")
                        .HasColumnType("text");

                    b.HasKey("SessionId", "GuestId");

                    b.ToTable("ReactionGuests");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Qa.Data.ReactionTotal", b =>
                {
                    b.Property<Guid>("SessionId")
                        .HasColumnType("uuid");

                    b.Property<Guid>("SlideId")
                        .HasColumnType("uuid");

                    b.Property<string>("Emoji")
                        .HasColumnType("text");

                    b.Property<int>("Count")
                        .HasColumnType("integer");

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
                        .HasColumnType("character varying(12)");

                    b.Property<string>("Email")
                        .HasColumnType("text");

                    b.Property<int>("Access")
                        .HasColumnType("integer");

                    b.HasKey("DeckId", "Email");

                    b.ToTable("DeckViewers");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Sharing.Email.EmailSuppression", b =>
                {
                    b.Property<string>("Email")
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("At")
                        .HasColumnType("timestamp with time zone");

                    b.HasKey("Email");

                    b.ToTable("EmailSuppressions");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Sharing.Email.ShareEmailRow", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("uuid");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("RecipientEmail")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("SentAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid>("SharerId")
                        .HasColumnType("uuid");

                    b.HasKey("Id");

                    b.HasIndex("RecipientEmail", "SentAt");

                    b.ToTable("ShareEmails");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Sharing.Limits.ShareRecipientRow", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("uuid");

                    b.Property<DateTimeOffset>("AddedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Email")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<Guid>("SharerId")
                        .HasColumnType("uuid");

                    b.HasKey("Id");

                    b.HasIndex("SharerId", "AddedAt");

                    b.ToTable("ShareRecipients");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Slides.Slide", b =>
                {
                    b.Property<Guid>("Id")
                        .ValueGeneratedOnAdd()
                        .HasColumnType("uuid");

                    b.Property<string>("DeckId")
                        .IsRequired()
                        .HasColumnType("character varying(12)");

                    b.Property<bool>("DeepDive")
                        .HasColumnType("boolean");

                    b.Property<DateTimeOffset?>("DeletedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("Layout")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Notes")
                        .HasColumnType("text");

                    b.Property<int?>("Part")
                        .HasColumnType("integer");

                    b.Property<int>("Position")
                        .HasColumnType("integer");

                    b.Property<long>("Revision")
                        .HasColumnType("bigint");

                    b.Property<string>("SlotsJson")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<int>("Steps")
                        .HasColumnType("integer");

                    b.Property<string>("Surface")
                        .HasColumnType("text");

                    b.Property<string>("TranslationsJson")
                        .HasColumnType("text");

                    b.HasKey("Id");

                    b.HasIndex("DeckId", "Position");

                    b.ToTable("Slides");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Templates.Data.TemplateAsset", b =>
                {
                    b.Property<string>("TemplateId")
                        .HasColumnType("character varying(16)");

                    b.Property<string>("Id")
                        .HasMaxLength(32)
                        .HasColumnType("character varying(32)");

                    b.Property<long>("Bytes")
                        .HasColumnType("bigint");

                    b.Property<string>("ContentType")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("CreatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("FileName")
                        .IsRequired()
                        .HasMaxLength(120)
                        .HasColumnType("character varying(120)");

                    b.Property<string>("Kind")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("MetaJson")
                        .HasColumnType("text");

                    b.Property<bool>("RightsConfirmed")
                        .HasColumnType("boolean");

                    b.Property<string>("Sha256")
                        .IsRequired()
                        .HasColumnType("text");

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
                        .HasColumnType("character varying(16)");

                    b.Property<string>("Access")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("ArchivedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<DateTimeOffset>("CreatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("Name")
                        .IsRequired()
                        .HasMaxLength(60)
                        .HasColumnType("character varying(60)");

                    b.Property<Guid>("OwnerId")
                        .HasColumnType("uuid");

                    b.Property<long>("Revision")
                        .HasColumnType("bigint");

                    b.Property<DateTimeOffset>("UpdatedAt")
                        .HasColumnType("timestamp with time zone");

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
                        .HasColumnType("text");

                    b.Property<DateTimeOffset>("ExpiresAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("FileName")
                        .IsRequired()
                        .HasMaxLength(120)
                        .HasColumnType("character varying(120)");

                    b.Property<string>("Kind")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<bool>("RightsConfirmed")
                        .HasColumnType("boolean");

                    b.Property<string>("TemplateId")
                        .IsRequired()
                        .HasColumnType("character varying(16)");

                    b.Property<DateTimeOffset?>("UsedAt")
                        .HasColumnType("timestamp with time zone");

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
                        .HasColumnType("character varying(16)");

                    b.Property<int>("Version")
                        .HasColumnType("integer");

                    b.Property<string>("FitWidthsJson")
                        .HasColumnType("text");

                    b.Property<string>("ManifestJson")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("PublishedAt")
                        .HasColumnType("timestamp with time zone");

                    b.HasKey("TemplateId", "Version");

                    b.ToTable("TemplateVersions", t =>
                        {
                            t.HasCheckConstraint("CK_TemplateVersions_Version", "\"Version\" >= 0");
                        });
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.Templates.Data.TemplateViewer", b =>
                {
                    b.Property<string>("TemplateId")
                        .HasColumnType("character varying(16)");

                    b.Property<string>("Email")
                        .HasColumnType("text");

                    b.HasKey("TemplateId", "Email");

                    b.ToTable("TemplateViewers");
                });

            modelBuilder.Entity("SlideWorks.WebApi.Features.TranslationEngine.Data.TranslationDebugSettingsRow", b =>
                {
                    b.Property<int>("Id")
                        .HasColumnType("integer");

                    b.Property<bool>("CaptionDebug")
                        .HasColumnType("boolean");

                    b.Property<DateTimeOffset>("ChangedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid?>("ChangedByUserId")
                        .HasColumnType("uuid");

                    b.Property<bool>("TranslationLog")
                        .HasColumnType("boolean");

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
                        .HasColumnType("integer");

                    b.Property<DateTimeOffset>("ChangedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid?>("ChangedByUserId")
                        .HasColumnType("uuid");

                    b.Property<string>("DefaultModelId")
                        .IsRequired()
                        .HasColumnType("text");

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
                        .HasColumnType("character varying(120)");

                    b.Property<DateTimeOffset>("CreatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid?>("CreatedByUserId")
                        .HasColumnType("uuid");

                    b.Property<bool>("DenyDataCollection")
                        .HasColumnType("boolean");

                    b.Property<string>("DisplayName")
                        .IsRequired()
                        .HasMaxLength(60)
                        .HasColumnType("character varying(60)");

                    b.Property<string>("LanguagesJson")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<int>("Parallel")
                        .HasColumnType("integer");

                    b.Property<bool>("ReasoningOff")
                        .HasColumnType("boolean");

                    b.Property<string>("RemoteModel")
                        .IsRequired()
                        .HasMaxLength(200)
                        .HasColumnType("character varying(200)");

                    b.Property<DateTimeOffset?>("RemovedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid?>("RemovedByUserId")
                        .HasColumnType("uuid");

                    b.Property<int>("TimeoutMs")
                        .HasColumnType("integer");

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
                        .HasColumnType("uuid");

                    b.Property<DateTimeOffset>("ChangedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<Guid?>("ChangedByUserId")
                        .HasColumnType("uuid");

                    b.Property<DateTimeOffset>("CreatedAt")
                        .HasColumnType("timestamp with time zone");

                    b.Property<string>("LangA")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("LangB")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("ModelId")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<DateTimeOffset?>("RemovedAt")
                        .HasColumnType("timestamp with time zone");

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
                        .HasColumnType("character varying(12)");

                    b.Property<bool>("Enabled")
                        .HasColumnType("boolean");

                    b.Property<string>("LanguagesJson")
                        .IsRequired()
                        .HasColumnType("text");

                    b.Property<string>("Primary")
                        .IsRequired()
                        .HasColumnType("text");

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
