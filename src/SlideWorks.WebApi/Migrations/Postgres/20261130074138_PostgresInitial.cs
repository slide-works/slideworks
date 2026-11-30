using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace SlideWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class PostgresInitial : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "AgentTokens",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TokenHash = table.Column<string>(type: "text", nullable: false),
                    Kind = table.Column<string>(type: "text", nullable: false),
                    FamilyId = table.Column<Guid>(type: "uuid", nullable: false),
                    ClientId = table.Column<string>(type: "text", nullable: false),
                    PresenterId = table.Column<Guid>(type: "uuid", nullable: false),
                    Scope = table.Column<string>(type: "text", nullable: false),
                    Resource = table.Column<string>(type: "text", nullable: false),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    IssuedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    LastUsedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    RevokedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    UsedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AgentTokens", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "DataProtectionKeys",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    FriendlyName = table.Column<string>(type: "text", nullable: true),
                    Xml = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DataProtectionKeys", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "EmailSuppressions",
                columns: table => new
                {
                    Email = table.Column<string>(type: "text", nullable: false),
                    At = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EmailSuppressions", x => x.Email);
                });

            migrationBuilder.CreateTable(
                name: "OAuthClients",
                columns: table => new
                {
                    ClientId = table.Column<string>(type: "text", nullable: false),
                    ClientName = table.Column<string>(type: "text", nullable: false),
                    RedirectUrisJson = table.Column<string>(type: "text", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OAuthClients", x => x.ClientId);
                });

            migrationBuilder.CreateTable(
                name: "OAuthCodes",
                columns: table => new
                {
                    CodeHash = table.Column<string>(type: "text", nullable: false),
                    ClientId = table.Column<string>(type: "text", nullable: false),
                    PresenterId = table.Column<Guid>(type: "uuid", nullable: false),
                    RedirectUri = table.Column<string>(type: "text", nullable: false),
                    CodeChallenge = table.Column<string>(type: "text", nullable: false),
                    Scope = table.Column<string>(type: "text", nullable: false),
                    Resource = table.Column<string>(type: "text", nullable: false),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    RedeemedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OAuthCodes", x => x.CodeHash);
                });

            migrationBuilder.CreateTable(
                name: "OAuthRequests",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    ClientId = table.Column<string>(type: "text", nullable: false),
                    PresenterId = table.Column<Guid>(type: "uuid", nullable: false),
                    RedirectUri = table.Column<string>(type: "text", nullable: false),
                    State = table.Column<string>(type: "text", nullable: true),
                    CodeChallenge = table.Column<string>(type: "text", nullable: false),
                    Scope = table.Column<string>(type: "text", nullable: false),
                    Resource = table.Column<string>(type: "text", nullable: false),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ConsumedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OAuthRequests", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "ShareEmails",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    RecipientEmail = table.Column<string>(type: "text", nullable: false),
                    SharerId = table.Column<Guid>(type: "uuid", nullable: false),
                    DeckId = table.Column<string>(type: "text", nullable: false),
                    SentAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ShareEmails", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "ShareRecipients",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    SharerId = table.Column<Guid>(type: "uuid", nullable: false),
                    DeckId = table.Column<string>(type: "text", nullable: false),
                    Email = table.Column<string>(type: "text", nullable: false),
                    AddedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ShareRecipients", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Users",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Email = table.Column<string>(type: "text", nullable: false),
                    Name = table.Column<string>(type: "text", nullable: false),
                    PictureUrl = table.Column<string>(type: "text", nullable: true),
                    GoogleSubject = table.Column<string>(type: "text", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    Access = table.Column<string>(type: "text", nullable: false),
                    IsAdmin = table.Column<bool>(type: "boolean", nullable: false),
                    AccessChangedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    AccessChangedBy = table.Column<Guid>(type: "uuid", nullable: true),
                    NameSetByPerson = table.Column<bool>(type: "boolean", nullable: false),
                    AvatarColour = table.Column<string>(type: "text", nullable: true),
                    PhotoId = table.Column<string>(type: "text", nullable: true),
                    PhotoContentType = table.Column<string>(type: "text", nullable: true),
                    TimeZone = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Users", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Decks",
                columns: table => new
                {
                    Id = table.Column<string>(type: "character varying(12)", maxLength: 12, nullable: false),
                    Slug = table.Column<string>(type: "text", nullable: false),
                    Title = table.Column<string>(type: "text", nullable: false),
                    Subtitle = table.Column<string>(type: "text", nullable: true),
                    Author = table.Column<string>(type: "text", nullable: true),
                    PartsJson = table.Column<string>(type: "text", nullable: false),
                    OwnerId = table.Column<Guid>(type: "uuid", nullable: false),
                    Sharing = table.Column<string>(type: "text", nullable: false),
                    Revision = table.Column<long>(type: "bigint", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    Template = table.Column<string>(type: "text", nullable: false),
                    TemplateVersion = table.Column<int>(type: "integer", nullable: true),
                    Palette = table.Column<string>(type: "text", nullable: false),
                    PaletteTokensJson = table.Column<string>(type: "text", nullable: true),
                    LogoImageId = table.Column<string>(type: "text", nullable: true),
                    Draft = table.Column<bool>(type: "boolean", nullable: false),
                    ChromeJson = table.Column<string>(type: "text", nullable: true),
                    TalkMinutes = table.Column<int>(type: "integer", nullable: true),
                    JoinCode = table.Column<string>(type: "character varying(6)", maxLength: 6, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Decks", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Decks_Users_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DevicePairingCodes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    CodeHash = table.Column<string>(type: "text", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UsedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DevicePairingCodes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_DevicePairingCodes_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DeviceSessions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    DeviceName = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    SecretHash = table.Column<string>(type: "text", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    LastUsedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    EndedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    EndReason = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeviceSessions", x => x.Id);
                    table.CheckConstraint("CK_DeviceSessions_DeviceName_Length", "length(\"DeviceName\") <= 80");
                    table.CheckConstraint("CK_DeviceSessions_EndReason", "\"EndReason\" IS NULL OR \"EndReason\" IN ('AppSignOut', 'WebSignOut', 'Expired', 'AccessChanged')");
                    table.ForeignKey(
                        name: "FK_DeviceSessions_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DeviceSignInCodes",
                columns: table => new
                {
                    CodeHash = table.Column<string>(type: "text", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    DeviceName = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Challenge = table.Column<string>(type: "text", nullable: false),
                    AccessStamp = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UsedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeviceSignInCodes", x => x.CodeHash);
                    table.CheckConstraint("CK_DeviceSignInCodes_DeviceName_Length", "length(\"DeviceName\") <= 80");
                    table.ForeignKey(
                        name: "FK_DeviceSignInCodes_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SpeechModels",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    Purpose = table.Column<string>(type: "text", nullable: false),
                    Engine = table.Column<string>(type: "text", nullable: false),
                    ModelType = table.Column<string>(type: "text", nullable: false),
                    LanguagesJson = table.Column<string>(type: "text", nullable: false),
                    FilesJson = table.Column<string>(type: "text", nullable: false),
                    Bytes = table.Column<long>(type: "bigint", nullable: false),
                    Licence = table.Column<string>(type: "text", nullable: true),
                    Active = table.Column<bool>(type: "boolean", nullable: false),
                    AddedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ChangedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ChangedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    RemovedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SpeechModels", x => x.Id);
                    table.CheckConstraint("CK_SpeechModels_Purpose", "\"Purpose\" IN ('stt', 'vad')");
                    table.ForeignKey(
                        name: "FK_SpeechModels_Users_ChangedByUserId",
                        column: x => x.ChangedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Templates",
                columns: table => new
                {
                    Id = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    OwnerId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    Access = table.Column<string>(type: "text", nullable: false),
                    Revision = table.Column<long>(type: "bigint", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ArchivedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Templates", x => x.Id);
                    table.CheckConstraint("CK_Templates_Access", "\"Access\" IN ('Private', 'Link', 'Named')");
                    table.CheckConstraint("CK_Templates_Name_Length", "length(\"Name\") <= 60");
                    table.ForeignKey(
                        name: "FK_Templates_Users_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "TranslationEngineSettings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false),
                    DefaultModelId = table.Column<string>(type: "text", nullable: false),
                    ChangedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ChangedByUserId = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TranslationEngineSettings", x => x.Id);
                    table.CheckConstraint("CK_TranslationEngineSettings_Single", "\"Id\" = 1");
                    table.ForeignKey(
                        name: "FK_TranslationEngineSettings_Users_ChangedByUserId",
                        column: x => x.ChangedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "TranslationPairOverrides",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    LangA = table.Column<string>(type: "text", nullable: false),
                    LangB = table.Column<string>(type: "text", nullable: false),
                    ModelId = table.Column<string>(type: "text", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ChangedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ChangedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    RemovedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TranslationPairOverrides", x => x.Id);
                    table.CheckConstraint("CK_TranslationPairOverrides_Pair_Order", "\"LangA\" < \"LangB\"");
                    table.ForeignKey(
                        name: "FK_TranslationPairOverrides_Users_ChangedByUserId",
                        column: x => x.ChangedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ActivityEntries",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    DeckId = table.Column<string>(type: "character varying(12)", nullable: false),
                    ActorName = table.Column<string>(type: "text", nullable: false),
                    ActorKind = table.Column<string>(type: "text", nullable: false),
                    Via = table.Column<string>(type: "text", nullable: false),
                    ActorUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    Tool = table.Column<string>(type: "text", nullable: true),
                    Summary = table.Column<string>(type: "text", nullable: false),
                    At = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ActivityEntries", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ActivityEntries_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "AudienceSessions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    DeckId = table.Column<string>(type: "character varying(12)", nullable: false),
                    StartedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    EndedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    PeakJoined = table.Column<int>(type: "integer", nullable: false),
                    JoinSlideFirstShownAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AudienceSessions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AudienceSessions_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "CaptionLines",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    DeckId = table.Column<string>(type: "character varying(12)", nullable: false),
                    RunId = table.Column<Guid>(type: "uuid", nullable: false),
                    Seq = table.Column<int>(type: "integer", nullable: false),
                    Lang = table.Column<string>(type: "text", nullable: false),
                    Slide = table.Column<int>(type: "integer", nullable: false),
                    ReceivedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    HeardAtMs = table.Column<long>(type: "bigint", nullable: false),
                    SttMs = table.Column<int>(type: "integer", nullable: false),
                    SttModelId = table.Column<string>(type: "text", nullable: false),
                    Confidence = table.Column<double>(type: "double precision", nullable: false),
                    Text = table.Column<string>(type: "text", nullable: true),
                    CleanupOutcome = table.Column<string>(type: "text", nullable: true),
                    CleanupModelId = table.Column<string>(type: "text", nullable: true),
                    CleanupMs = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CaptionLines", x => x.Id);
                    table.CheckConstraint("CK_CaptionLines_CleanupOutcome", "\"CleanupOutcome\" IS NULL OR \"CleanupOutcome\" IN ('Off', 'Cleaned', 'Unchanged', 'Empty', 'TimedOut', 'Failed')");
                    table.ForeignKey(
                        name: "FK_CaptionLines_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DeckCorrections",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    DeckId = table.Column<string>(type: "character varying(12)", nullable: false),
                    Heard = table.Column<string>(type: "text", nullable: false),
                    Meant = table.Column<string>(type: "text", nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeckCorrections", x => x.Id);
                    table.ForeignKey(
                        name: "FK_DeckCorrections_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "DeckImages",
                columns: table => new
                {
                    Id = table.Column<string>(type: "character varying(14)", maxLength: 14, nullable: false),
                    DeckId = table.Column<string>(type: "character varying(12)", nullable: false),
                    Name = table.Column<string>(type: "text", nullable: false),
                    ContentType = table.Column<string>(type: "text", nullable: false),
                    SizeBytes = table.Column<long>(type: "bigint", nullable: true),
                    StoragePath = table.Column<string>(type: "text", nullable: true),
                    UploadTokenHash = table.Column<string>(type: "text", nullable: true),
                    UploadExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    UploadedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeckImages", x => x.Id);
                    table.ForeignKey(
                        name: "FK_DeckImages_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "DeckTranslationSettings",
                columns: table => new
                {
                    DeckId = table.Column<string>(type: "character varying(12)", nullable: false),
                    Enabled = table.Column<bool>(type: "boolean", nullable: false),
                    Primary = table.Column<string>(type: "text", nullable: false),
                    LanguagesJson = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeckTranslationSettings", x => x.DeckId);
                    table.ForeignKey(
                        name: "FK_DeckTranslationSettings_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DeckViewers",
                columns: table => new
                {
                    DeckId = table.Column<string>(type: "character varying(12)", nullable: false),
                    Email = table.Column<string>(type: "text", nullable: false),
                    Access = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeckViewers", x => new { x.DeckId, x.Email });
                    table.ForeignKey(
                        name: "FK_DeckViewers_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "QaSettingsRows",
                columns: table => new
                {
                    DeckId = table.Column<string>(type: "character varying(12)", nullable: false),
                    Questions = table.Column<string>(type: "text", nullable: false),
                    Review = table.Column<bool>(type: "boolean", nullable: false),
                    Names = table.Column<bool>(type: "boolean", nullable: false),
                    Reactions = table.Column<bool>(type: "boolean", nullable: false),
                    ShowOn = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QaSettingsRows", x => x.DeckId);
                    table.CheckConstraint("CK_QaSettingsRows_Questions", "\"Questions\" IN ('Open', 'Closed', 'Off')");
                    table.CheckConstraint("CK_QaSettingsRows_ShowOn", "\"ShowOn\" IN ('AnySlide', 'QaSlide')");
                    table.ForeignKey(
                        name: "FK_QaSettingsRows_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Slides",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    DeckId = table.Column<string>(type: "character varying(12)", nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: false),
                    Layout = table.Column<string>(type: "text", nullable: false),
                    Part = table.Column<int>(type: "integer", nullable: true),
                    SlotsJson = table.Column<string>(type: "text", nullable: false),
                    Notes = table.Column<string>(type: "text", nullable: true),
                    TranslationsJson = table.Column<string>(type: "text", nullable: true),
                    Steps = table.Column<int>(type: "integer", nullable: false),
                    Revision = table.Column<long>(type: "bigint", nullable: false),
                    DeepDive = table.Column<bool>(type: "boolean", nullable: false),
                    Surface = table.Column<string>(type: "text", nullable: true),
                    DeletedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Slides", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Slides_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "TemplateAssets",
                columns: table => new
                {
                    Id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    TemplateId = table.Column<string>(type: "character varying(16)", nullable: false),
                    Kind = table.Column<string>(type: "text", nullable: false),
                    FileName = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    ContentType = table.Column<string>(type: "text", nullable: false),
                    Sha256 = table.Column<string>(type: "text", nullable: false),
                    Bytes = table.Column<long>(type: "bigint", nullable: false),
                    MetaJson = table.Column<string>(type: "text", nullable: true),
                    RightsConfirmed = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TemplateAssets", x => new { x.TemplateId, x.Id });
                    table.CheckConstraint("CK_TemplateAssets_FileName_Length", "length(\"FileName\") <= 120");
                    table.CheckConstraint("CK_TemplateAssets_Kind", "\"Kind\" IN ('font', 'logo', 'art', 'layout')");
                    table.ForeignKey(
                        name: "FK_TemplateAssets_Templates_TemplateId",
                        column: x => x.TemplateId,
                        principalTable: "Templates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "TemplateUploads",
                columns: table => new
                {
                    TokenHash = table.Column<string>(type: "text", nullable: false),
                    TemplateId = table.Column<string>(type: "character varying(16)", nullable: false),
                    Kind = table.Column<string>(type: "text", nullable: false),
                    FileName = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    RightsConfirmed = table.Column<bool>(type: "boolean", nullable: false),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UsedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TemplateUploads", x => x.TokenHash);
                    table.CheckConstraint("CK_TemplateUploads_FileName_Length", "length(\"FileName\") <= 120");
                    table.CheckConstraint("CK_TemplateUploads_Kind", "\"Kind\" IN ('font', 'logo', 'art', 'layout')");
                    table.ForeignKey(
                        name: "FK_TemplateUploads_Templates_TemplateId",
                        column: x => x.TemplateId,
                        principalTable: "Templates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "TemplateVersions",
                columns: table => new
                {
                    TemplateId = table.Column<string>(type: "character varying(16)", nullable: false),
                    Version = table.Column<int>(type: "integer", nullable: false),
                    ManifestJson = table.Column<string>(type: "text", nullable: false),
                    FitWidthsJson = table.Column<string>(type: "text", nullable: true),
                    PublishedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TemplateVersions", x => new { x.TemplateId, x.Version });
                    table.CheckConstraint("CK_TemplateVersions_Version", "\"Version\" >= 0");
                    table.ForeignKey(
                        name: "FK_TemplateVersions_Templates_TemplateId",
                        column: x => x.TemplateId,
                        principalTable: "Templates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "TemplateViewers",
                columns: table => new
                {
                    TemplateId = table.Column<string>(type: "character varying(16)", nullable: false),
                    Email = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TemplateViewers", x => new { x.TemplateId, x.Email });
                    table.ForeignKey(
                        name: "FK_TemplateViewers_Templates_TemplateId",
                        column: x => x.TemplateId,
                        principalTable: "Templates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "AudienceJoins",
                columns: table => new
                {
                    SessionId = table.Column<Guid>(type: "uuid", nullable: false),
                    GuestId = table.Column<string>(type: "text", nullable: false),
                    JoinedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AudienceJoins", x => new { x.SessionId, x.GuestId });
                    table.ForeignKey(
                        name: "FK_AudienceJoins_AudienceSessions_SessionId",
                        column: x => x.SessionId,
                        principalTable: "AudienceSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "ReactionGuests",
                columns: table => new
                {
                    SessionId = table.Column<Guid>(type: "uuid", nullable: false),
                    GuestId = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ReactionGuests", x => new { x.SessionId, x.GuestId });
                    table.ForeignKey(
                        name: "FK_ReactionGuests_AudienceSessions_SessionId",
                        column: x => x.SessionId,
                        principalTable: "AudienceSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "CaptionDeliveries",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    LineId = table.Column<Guid>(type: "uuid", nullable: false),
                    Lang = table.Column<string>(type: "text", nullable: false),
                    Outcome = table.Column<string>(type: "text", nullable: false),
                    TranslateModelId = table.Column<string>(type: "text", nullable: true),
                    TranslateMs = table.Column<int>(type: "integer", nullable: false),
                    SendMs = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CaptionDeliveries", x => x.Id);
                    table.CheckConstraint("CK_CaptionDeliveries_Outcome", "\"Outcome\" IN ('Translated', 'NotSupported', 'TimedOut', 'Unreachable', 'NotConfigured')");
                    table.ForeignKey(
                        name: "FK_CaptionDeliveries_CaptionLines_LineId",
                        column: x => x.LineId,
                        principalTable: "CaptionLines",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "OpenResponses",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    DeckId = table.Column<string>(type: "character varying(12)", maxLength: 12, nullable: false),
                    SlideId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OpenResponses", x => x.Id);
                    table.CheckConstraint("CK_OpenResponses_Kind", "\"Kind\" IN ('WordCloud', 'OpenText')");
                    table.ForeignKey(
                        name: "FK_OpenResponses_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OpenResponses_Slides_SlideId",
                        column: x => x.SlideId,
                        principalTable: "Slides",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Polls",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "text", nullable: false),
                    SlideId = table.Column<Guid>(type: "uuid", nullable: true),
                    DeckId = table.Column<string>(type: "character varying(12)", nullable: false),
                    Pick = table.Column<string>(type: "text", nullable: false),
                    Max = table.Column<int>(type: "integer", nullable: true),
                    Results = table.Column<string>(type: "text", nullable: false),
                    Correct = table.Column<int>(type: "integer", nullable: true),
                    Opens = table.Column<string>(type: "text", nullable: false),
                    Privacy = table.Column<string>(type: "text", nullable: false),
                    Answers = table.Column<string>(type: "text", nullable: false, defaultValue: "Choice")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Polls", x => x.Id);
                    table.CheckConstraint("CK_Polls_Kind_SlideId", "(\"Kind\" = 'Slide' AND \"SlideId\" IS NOT NULL) OR (\"Kind\" = 'Qa' AND \"SlideId\" IS NULL)");
                    table.ForeignKey(
                        name: "FK_Polls_Decks_DeckId",
                        column: x => x.DeckId,
                        principalTable: "Decks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Polls_Slides_SlideId",
                        column: x => x.SlideId,
                        principalTable: "Slides",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "QaSlideSwitchRows",
                columns: table => new
                {
                    SlideId = table.Column<Guid>(type: "uuid", nullable: false),
                    Questions = table.Column<bool>(type: "boolean", nullable: false),
                    Reactions = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QaSlideSwitchRows", x => x.SlideId);
                    table.ForeignKey(
                        name: "FK_QaSlideSwitchRows_Slides_SlideId",
                        column: x => x.SlideId,
                        principalTable: "Slides",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ReactionTotals",
                columns: table => new
                {
                    SessionId = table.Column<Guid>(type: "uuid", nullable: false),
                    SlideId = table.Column<Guid>(type: "uuid", nullable: false),
                    Emoji = table.Column<string>(type: "text", nullable: false),
                    Count = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ReactionTotals", x => new { x.SessionId, x.SlideId, x.Emoji });
                    table.CheckConstraint("CK_ReactionTotals_Count", "\"Count\" >= 0");
                    table.CheckConstraint("CK_ReactionTotals_Emoji", "\"Emoji\" IN ('ThumbsUp', 'Heart', 'Laugh', 'Wow', 'Clap')");
                    table.ForeignKey(
                        name: "FK_ReactionTotals_AudienceSessions_SessionId",
                        column: x => x.SessionId,
                        principalTable: "AudienceSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ReactionTotals_Slides_SlideId",
                        column: x => x.SlideId,
                        principalTable: "Slides",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "OpenRounds",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OpenResponseId = table.Column<Guid>(type: "uuid", nullable: false),
                    SessionId = table.Column<Guid>(type: "uuid", nullable: false),
                    Number = table.Column<int>(type: "integer", nullable: false),
                    Revision = table.Column<int>(type: "integer", nullable: false),
                    OpenedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    ClosedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    RevealedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OpenRounds", x => x.Id);
                    table.CheckConstraint("CK_OpenRounds_Number", "\"Number\" >= 1");
                    table.CheckConstraint("CK_OpenRounds_Revision", "\"Revision\" >= 0");
                    table.ForeignKey(
                        name: "FK_OpenRounds_AudienceSessions_SessionId",
                        column: x => x.SessionId,
                        principalTable: "AudienceSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OpenRounds_OpenResponses_OpenResponseId",
                        column: x => x.OpenResponseId,
                        principalTable: "OpenResponses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PollRounds",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    PollId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "text", nullable: false),
                    SlideId = table.Column<Guid>(type: "uuid", nullable: true),
                    SessionId = table.Column<Guid>(type: "uuid", nullable: false),
                    Number = table.Column<int>(type: "integer", nullable: false),
                    OpenedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    ClosedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    RevealedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    AnswerShownAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    JoinedAtClose = table.Column<int>(type: "integer", nullable: true),
                    Final = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PollRounds", x => x.Id);
                    table.CheckConstraint("CK_PollRounds_Kind_SlideId", "(\"Kind\" = 'Slide' AND \"SlideId\" IS NOT NULL) OR (\"Kind\" = 'Qa' AND \"SlideId\" IS NULL)");
                    table.ForeignKey(
                        name: "FK_PollRounds_AudienceSessions_SessionId",
                        column: x => x.SessionId,
                        principalTable: "AudienceSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PollRounds_Polls_PollId",
                        column: x => x.PollId,
                        principalTable: "Polls",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PollRounds_Slides_SlideId",
                        column: x => x.SlideId,
                        principalTable: "Slides",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "OpenEntries",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    RoundId = table.Column<Guid>(type: "uuid", nullable: false),
                    GuestId = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: false),
                    Text = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    TextKey = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    HiddenAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    Arrival = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OpenEntries", x => x.Id);
                    table.CheckConstraint("CK_OpenEntries_Position", "\"Position\" >= 0");
                    table.CheckConstraint("CK_OpenEntries_Text_Length", "length(\"Text\") <= 200");
                    table.CheckConstraint("CK_OpenEntries_TextKey_Length", "length(\"TextKey\") <= 200");
                    table.ForeignKey(
                        name: "FK_OpenEntries_OpenRounds_RoundId",
                        column: x => x.RoundId,
                        principalTable: "OpenRounds",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PollAnswers",
                columns: table => new
                {
                    RoundId = table.Column<Guid>(type: "uuid", nullable: false),
                    GuestId = table.Column<string>(type: "text", nullable: false),
                    Picks = table.Column<int[]>(type: "integer[]", nullable: false),
                    Text = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    Revision = table.Column<int>(type: "integer", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PollAnswers", x => new { x.RoundId, x.GuestId });
                    table.CheckConstraint("CK_PollAnswers_Text_Length", "\"Text\" IS NULL OR length(\"Text\") <= 200");
                    table.ForeignKey(
                        name: "FK_PollAnswers_PollRounds_RoundId",
                        column: x => x.RoundId,
                        principalTable: "PollRounds",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PollOptions",
                columns: table => new
                {
                    RoundId = table.Column<Guid>(type: "uuid", nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: false),
                    Text = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PollOptions", x => new { x.RoundId, x.Position });
                    table.CheckConstraint("CK_PollOptions_Text_Length", "length(\"Text\") <= 200");
                    table.ForeignKey(
                        name: "FK_PollOptions_PollRounds_RoundId",
                        column: x => x.RoundId,
                        principalTable: "PollRounds",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Questions",
                columns: table => new
                {
                    RoundId = table.Column<Guid>(type: "uuid", nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: false),
                    GuestId = table.Column<string>(type: "text", nullable: false),
                    Name = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: true),
                    State = table.Column<string>(type: "text", nullable: false),
                    HiddenAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    OnScreen = table.Column<bool>(type: "boolean", nullable: false),
                    AskedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    AnsweredAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Questions", x => new { x.RoundId, x.Position });
                    table.CheckConstraint("CK_Questions_Name_Length", "\"Name\" IS NULL OR length(\"Name\") <= 30");
                    table.CheckConstraint("CK_Questions_OnScreen", "\"OnScreen\" = FALSE OR (\"State\" = 'Open' AND \"HiddenAt\" IS NULL)");
                    table.CheckConstraint("CK_Questions_State", "\"State\" IN ('Waiting', 'Open', 'Answered')");
                    table.ForeignKey(
                        name: "FK_Questions_PollOptions_RoundId_Position",
                        columns: x => new { x.RoundId, x.Position },
                        principalTable: "PollOptions",
                        principalColumns: new[] { "RoundId", "Position" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ActivityEntries_DeckId_At",
                table: "ActivityEntries",
                columns: new[] { "DeckId", "At" });

            migrationBuilder.CreateIndex(
                name: "IX_AgentTokens_FamilyId",
                table: "AgentTokens",
                column: "FamilyId");

            migrationBuilder.CreateIndex(
                name: "IX_AgentTokens_TokenHash",
                table: "AgentTokens",
                column: "TokenHash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_AudienceSessions_DeckId_Open",
                table: "AudienceSessions",
                column: "DeckId",
                unique: true,
                filter: "\"EndedAt\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_AudienceSessions_DeckId_StartedAt",
                table: "AudienceSessions",
                columns: new[] { "DeckId", "StartedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_CaptionDeliveries_LineId",
                table: "CaptionDeliveries",
                column: "LineId");

            migrationBuilder.CreateIndex(
                name: "IX_CaptionLines_DeckId",
                table: "CaptionLines",
                column: "DeckId");

            migrationBuilder.CreateIndex(
                name: "IX_CaptionLines_RunId_Seq",
                table: "CaptionLines",
                columns: new[] { "RunId", "Seq" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_DeckCorrections_DeckId_Position",
                table: "DeckCorrections",
                columns: new[] { "DeckId", "Position" });

            migrationBuilder.CreateIndex(
                name: "IX_DeckImages_DeckId",
                table: "DeckImages",
                column: "DeckId");

            migrationBuilder.CreateIndex(
                name: "IX_DeckImages_UploadTokenHash",
                table: "DeckImages",
                column: "UploadTokenHash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Decks_JoinCode",
                table: "Decks",
                column: "JoinCode",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Decks_OwnerId",
                table: "Decks",
                column: "OwnerId");

            migrationBuilder.CreateIndex(
                name: "IX_DevicePairingCodes_CodeHash",
                table: "DevicePairingCodes",
                column: "CodeHash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_DevicePairingCodes_UserId",
                table: "DevicePairingCodes",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_DeviceSessions_SecretHash",
                table: "DeviceSessions",
                column: "SecretHash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_DeviceSessions_UserId",
                table: "DeviceSessions",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_DeviceSignInCodes_UserId",
                table: "DeviceSignInCodes",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_OpenEntries_RoundId_Arrival",
                table: "OpenEntries",
                columns: new[] { "RoundId", "Arrival" });

            migrationBuilder.CreateIndex(
                name: "IX_OpenEntries_RoundId_GuestId_Position",
                table: "OpenEntries",
                columns: new[] { "RoundId", "GuestId", "Position" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OpenEntries_RoundId_TextKey",
                table: "OpenEntries",
                columns: new[] { "RoundId", "TextKey" });

            migrationBuilder.CreateIndex(
                name: "IX_OpenResponses_DeckId",
                table: "OpenResponses",
                column: "DeckId");

            migrationBuilder.CreateIndex(
                name: "IX_OpenResponses_SlideId",
                table: "OpenResponses",
                column: "SlideId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OpenRounds_OpenResponseId_SessionId_Number",
                table: "OpenRounds",
                columns: new[] { "OpenResponseId", "SessionId", "Number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OpenRounds_SessionId",
                table: "OpenRounds",
                column: "SessionId");

            migrationBuilder.CreateIndex(
                name: "IX_PollRounds_PollId_SessionId_Number",
                table: "PollRounds",
                columns: new[] { "PollId", "SessionId", "Number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PollRounds_SessionId_Kind_Open",
                table: "PollRounds",
                columns: new[] { "SessionId", "Kind" },
                unique: true,
                filter: "\"ClosedAt\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_PollRounds_SlideId",
                table: "PollRounds",
                column: "SlideId");

            migrationBuilder.CreateIndex(
                name: "IX_Polls_DeckId",
                table: "Polls",
                column: "DeckId");

            migrationBuilder.CreateIndex(
                name: "IX_Polls_DeckId_Qa",
                table: "Polls",
                column: "DeckId",
                unique: true,
                filter: "\"Kind\" = 'Qa'");

            migrationBuilder.CreateIndex(
                name: "IX_Polls_SlideId",
                table: "Polls",
                column: "SlideId",
                unique: true,
                filter: "\"SlideId\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Questions_RoundId_OnScreen",
                table: "Questions",
                column: "RoundId",
                unique: true,
                filter: "\"OnScreen\" = TRUE");

            migrationBuilder.CreateIndex(
                name: "IX_ReactionTotals_SlideId",
                table: "ReactionTotals",
                column: "SlideId");

            migrationBuilder.CreateIndex(
                name: "IX_ShareEmails_RecipientEmail_SentAt",
                table: "ShareEmails",
                columns: new[] { "RecipientEmail", "SentAt" });

            migrationBuilder.CreateIndex(
                name: "IX_ShareRecipients_SharerId_AddedAt",
                table: "ShareRecipients",
                columns: new[] { "SharerId", "AddedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Slides_DeckId_Position",
                table: "Slides",
                columns: new[] { "DeckId", "Position" });

            migrationBuilder.CreateIndex(
                name: "IX_SpeechModels_ChangedByUserId",
                table: "SpeechModels",
                column: "ChangedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_Templates_OwnerId",
                table: "Templates",
                column: "OwnerId");

            migrationBuilder.CreateIndex(
                name: "IX_TemplateUploads_TemplateId",
                table: "TemplateUploads",
                column: "TemplateId");

            migrationBuilder.CreateIndex(
                name: "IX_TranslationEngineSettings_ChangedByUserId",
                table: "TranslationEngineSettings",
                column: "ChangedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_TranslationPairOverrides_ChangedByUserId",
                table: "TranslationPairOverrides",
                column: "ChangedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_TranslationPairOverrides_Pair_Live",
                table: "TranslationPairOverrides",
                columns: new[] { "LangA", "LangB" },
                unique: true,
                filter: "\"RemovedAt\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Users_Email",
                table: "Users",
                column: "Email",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Users_GoogleSubject",
                table: "Users",
                column: "GoogleSubject",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ActivityEntries");

            migrationBuilder.DropTable(
                name: "AgentTokens");

            migrationBuilder.DropTable(
                name: "AudienceJoins");

            migrationBuilder.DropTable(
                name: "CaptionDeliveries");

            migrationBuilder.DropTable(
                name: "DataProtectionKeys");

            migrationBuilder.DropTable(
                name: "DeckCorrections");

            migrationBuilder.DropTable(
                name: "DeckImages");

            migrationBuilder.DropTable(
                name: "DeckTranslationSettings");

            migrationBuilder.DropTable(
                name: "DeckViewers");

            migrationBuilder.DropTable(
                name: "DevicePairingCodes");

            migrationBuilder.DropTable(
                name: "DeviceSessions");

            migrationBuilder.DropTable(
                name: "DeviceSignInCodes");

            migrationBuilder.DropTable(
                name: "EmailSuppressions");

            migrationBuilder.DropTable(
                name: "OAuthClients");

            migrationBuilder.DropTable(
                name: "OAuthCodes");

            migrationBuilder.DropTable(
                name: "OAuthRequests");

            migrationBuilder.DropTable(
                name: "OpenEntries");

            migrationBuilder.DropTable(
                name: "PollAnswers");

            migrationBuilder.DropTable(
                name: "QaSettingsRows");

            migrationBuilder.DropTable(
                name: "QaSlideSwitchRows");

            migrationBuilder.DropTable(
                name: "Questions");

            migrationBuilder.DropTable(
                name: "ReactionGuests");

            migrationBuilder.DropTable(
                name: "ReactionTotals");

            migrationBuilder.DropTable(
                name: "ShareEmails");

            migrationBuilder.DropTable(
                name: "ShareRecipients");

            migrationBuilder.DropTable(
                name: "SpeechModels");

            migrationBuilder.DropTable(
                name: "TemplateAssets");

            migrationBuilder.DropTable(
                name: "TemplateUploads");

            migrationBuilder.DropTable(
                name: "TemplateVersions");

            migrationBuilder.DropTable(
                name: "TemplateViewers");

            migrationBuilder.DropTable(
                name: "TranslationEngineSettings");

            migrationBuilder.DropTable(
                name: "TranslationPairOverrides");

            migrationBuilder.DropTable(
                name: "CaptionLines");

            migrationBuilder.DropTable(
                name: "OpenRounds");

            migrationBuilder.DropTable(
                name: "PollOptions");

            migrationBuilder.DropTable(
                name: "Templates");

            migrationBuilder.DropTable(
                name: "OpenResponses");

            migrationBuilder.DropTable(
                name: "PollRounds");

            migrationBuilder.DropTable(
                name: "AudienceSessions");

            migrationBuilder.DropTable(
                name: "Polls");

            migrationBuilder.DropTable(
                name: "Slides");

            migrationBuilder.DropTable(
                name: "Decks");

            migrationBuilder.DropTable(
                name: "Users");
        }
    }
}
