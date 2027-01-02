using System.Text.Json;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly;

// One raw-wire case per MCP tool, grouped by feature folder. Add a case here when a tool is added; McpWireCoverageTests compares this map with tools/list only and fails until they agree.
public static class McpWireCases
{
    private const string QUOTE = """{"quote":"Ship it","attribution":"Sam Rivera"}""";

    // Tools whose case asserts a specific error, with the reason each cannot succeed. At most 5 (a decision the owner can overturn); each needs a reason.
    public static IReadOnlyDictionary<string, string> ExpectedErrorOnly { get; } = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["run_backup"] = "A run needs saved settings, a destination and a temporary folder no other host sweeps. BackupToolTests runs one for real.",
    };

    public static IReadOnlyDictionary<string, McpWireCase> All { get; } = new Dictionary<string, McpWireCase>(StringComparer.Ordinal)
    {
        // Decks
        ["create_deck"] = Plain(_ => """{"title":"Wire check","parts":["One","Two"]}"""),
        ["delete_deck"] = Plain(async c =>
        {
            var made = await c.SetUpAsync("create_deck", new { title = "Delete on the wire" });
            return Json(new { deck = made.GetProperty("deck").GetString(), confirmed = true });
        }),
        ["get_deck"] = Plain(c => Json(new { deck = c.Deck })),
        ["get_deck_url"] = Plain(c => Json(new { deck = c.Deck, slide = 2, step = 0 })),
        ["list_decks"] = Plain(_ => "{}"),
        ["list_deleted_decks"] = Plain(_ => "{}"),
        ["restore_deck"] = Plain(async c =>
        {
            var made = await c.SetUpAsync("create_deck", new { title = "Restore on the wire" });
            var deck = made.GetProperty("deck").GetString();
            await c.SetUpAsync("delete_deck", new { deck, confirmed = true });
            return Json(new { deck, confirmed = true });
        }),
        ["list_blocks"] = Plain(_ => "{}"),
        ["list_layouts"] = Plain(_ => "{}"),

        // Folders and pins: the cases that name a folder make one first and use the id it answers.
        ["create_folder"] = Plain(_ => Json(new { name = FolderName() })),
        ["rename_folder"] = Plain(async c => Json(new { folder = await MadeFolderAsync(c), name = FolderName() })),
        ["delete_folder"] = Plain(async c => Json(new { folder = await MadeFolderAsync(c), confirmed = true })),
        ["move_to_folder"] = Plain(async c => Json(new { deck = c.Deck, folder = await MadeFolderAsync(c) })),
        ["pin_deck"] = Plain(c => Json(new { deck = c.Deck, pinned = true })),

        // Slides
        ["add_slide"] = Plain(c => $$$"""{"deck":"{{{c.Deck}}}","layout":"quote","surface":"dark","slots":{{{QUOTE}}}}"""),
        ["add_slides"] = Plain(c => $$$"""{"deck":"{{{c.Deck}}}","slides":[{"layout":"quote","surface":"dark","slots":{{{QUOTE}}}}],"position":"end"}""", StoredEverySlide),
        ["update_slide"] = Plain(async c => $$$"""{"deck":"{{{c.Deck}}}","slide":1,"revision":{{{await c.RevisionOfSlideAsync(1)}}},"surface":"dark","slots":{{{QUOTE}}}}"""),
        ["move_slide"] = Plain(c => Json(new { deck = c.Deck, slide = 1, to = 2 })),
        ["delete_slide"] = Plain(c => Json(new { deck = c.Deck, slide = 1 })),
        ["set_notes"] = Plain(c => Json(new { deck = c.Deck, notes = new[] { new { slide = 1, text = "Open with the story." } } })),
        ["set_parent"] = Plain(async c =>
        {
            var parent = await c.SetUpAsync("create_deck", new { title = "Parent on the wire" });
            var made = await c.SetUpAsync("create_deck", new { title = "Inside on the wire" });
            return Json(new { deck = made.GetProperty("deck").GetString(), parent = parent.GetProperty("deck").GetString() });
        }),
        ["set_parts"] = Plain(c => Json(new { deck = c.Deck, parts = new[] { "Open", "Close" } })),
        ["set_title"] = Plain(c => Json(new { deck = c.Deck, title = "Renamed" })),
        ["validate_slide"] = Plain(c => $$"""{"deck":"{{c.Deck}}","layout":"quote","slots":{{QUOTE}},"surface":"dark"}"""),

        // Guides
        ["chart_guide"] = Plain(_ => "{}", HasAGuide),
        ["data_guide"] = Plain(_ => "{}", HasAGuide),

        // Import
        ["import_guide"] = Plain(_ => "{}"),

        // Look
        ["list_palettes"] = Plain(_ => "{}"),
        ["list_templates"] = Plain(_ => "{}"),
        ["set_look"] = Plain(c => $$$"""{"deck":"{{{c.Deck}}}","draft":true,"chrome":{"footer":"author","topBar":"none"}}"""),

        // Render and checks
        ["preview_deck"] = Plain(c => Json(new { deck = c.Deck, slides = new[] { 1 } })),
        ["check_deck"] = Plain(c => Json(new { deck = c.Deck, slides = new[] { 1 } })),

        // Translation log (the admin's agent)
        ["get_translation_log"] = new(_ => Task.FromResult("{}"), Caller: TestUser.Ada),

        // Backups (the admin's agent)
        ["backup_status"] = new(_ => Task.FromResult("{}"), Caller: TestUser.Ada),
        ["run_backup"] = new(_ => Task.FromResult("{}"), ErrorContains: "Save the backup settings first.", Caller: TestUser.Ada),

        // Sharing and presenting
        ["set_sharing"] = Plain(c => Json(new { deck = c.Deck, level = "named", viewers = new[] { "alex@team.example" } })),
        ["set_talk_length"] = Plain(c => Json(new { deck = c.Deck, minutes = 20 })),

        // Polls
        ["add_poll_option"] = Plain(c => Json(new { deck = c.Deck, slide = McpWireContext.POLL_SLIDE, text = "Over 500 lines" })),
        ["update_poll"] = Plain(c => Json(new { deck = c.Deck, slide = McpWireContext.POLL_SLIDE, pick = "upTo", max = 2, results = "afterAnswer", opens = "manual" })),
        ["get_poll_results"] = Plain(c => Json(new { deck = c.Deck, slide = McpWireContext.POLL_SLIDE })),
        ["open_poll"] = Plain(c => Json(new { deck = c.Deck, slide = McpWireContext.POLL_SLIDE })),
        ["close_poll"] = Plain(async c =>
        {
            await c.SetUpAsync("open_poll", new { deck = c.Deck, slide = McpWireContext.POLL_SLIDE });
            return Json(new { deck = c.Deck, slide = McpWireContext.POLL_SLIDE });
        }),

        // Results
        ["get_results"] = Plain(c => Json(new { deck = c.Deck })),

        // Open responses
        ["open_word_cloud"] = Plain(c => Json(new { deck = c.Deck, slide = McpWireContext.WORD_CLOUD_SLIDE })),
        ["close_word_cloud"] = Plain(async c =>
        {
            await c.SetUpAsync("open_word_cloud", new { deck = c.Deck, slide = McpWireContext.WORD_CLOUD_SLIDE });
            return Json(new { deck = c.Deck, slide = McpWireContext.WORD_CLOUD_SLIDE });
        }),
        ["open_open_text"] = Plain(c => Json(new { deck = c.Deck, slide = McpWireContext.OPEN_TEXT_SLIDE })),
        ["close_open_text"] = Plain(async c =>
        {
            await c.SetUpAsync("open_open_text", new { deck = c.Deck, slide = McpWireContext.OPEN_TEXT_SLIDE });
            return Json(new { deck = c.Deck, slide = McpWireContext.OPEN_TEXT_SLIDE });
        }),

        // Q&A
        ["update_qa"] = Plain(c => Json(new { deck = c.Deck, questions = "closed", show_on = "qaSlide", review = true })),
        ["get_questions"] = Plain(c => Json(new { deck = c.Deck, state = "open" })),

        // Feedback (SW-2084): seeded through the owner's REST route (person-only), since no MCP tool creates a comment.
        ["get_feedback"] = Plain(async c =>
        {
            await c.FeedbackCommentIdAsync(1, "Wire check comment.");
            return Json(new { deck = c.Deck });
        }),
        ["answer_feedback"] = Plain(async c =>
        {
            var comment = await c.FeedbackCommentIdAsync(1, "Can we make this chart bigger?");
            return Json(new { deck = c.Deck, entries = new[] { new { comment, changed = true, reply = "Bumped it up." } } });
        }),

        // Translations
        ["set_translations"] = Plain(c => Json(new { deck = c.Deck, enabled = true, primary = "en", languages = new[] { "es", "th" } })),
        ["translate_slides"] = Plain(async c =>
        {
            await c.TranslationsOnAsync("th");
            return $$$"""{"deck":"{{{c.Deck}}}","language":"th","slides":[{"slide":1,"revision":{{{await c.RevisionOfSlideAsync(1)}}},"lines":{"/quote":"Ship it","/attribution":null}}]}""";
        }),

        // Images
        ["image_guide"] = Plain(_ => "{}"),
        ["upload_image"] = Plain(c => Json(new { deck = c.Deck, name = "map.png", contentType = "image/png" })),
        ["upload_images"] = Plain(c => Json(new { deck = c.Deck, files = new[] { new { name = "a.png", contentType = "image/png" }, new { name = "b.webp", contentType = "image/webp" } } })),

        // Templates
        ["create_template"] = Plain(_ => """{"name":"Offsite","from":"workshop","manifest":{"purpose":"Offsites."}}"""),
        ["get_template"] = Plain(async c => Json(new { template = await c.TemplateAsync() })),
        ["update_template"] = Plain(async c => Json(new { template = await c.TemplateAsync(), manifest = new { purpose = "Changed." } })),
        ["upload_asset"] = Plain(async c => Json(new { template = await c.TemplateAsync(), kind = "font", filename = "brand-sans.woff2" })),
        ["check_layout"] = Plain(async c => Json(new
        {
            template = await c.TemplateAsync(),
            document = new
            {
                markup = """<p class="line" data-slot="headline"></p>""",
                css = ".line { font-size: 40px; }",
                slots = new { name = "one-line", description = "One line.", surface = "light", slots = new { headline = new { type = "text", max = 40 } } },
            },
        })),
        ["publish_template"] = Plain(async c => Json(new { template = await c.TemplateAsync() })),

        // Playbooks: the cases that name a playbook make one first and use the id it answers.
        ["create_playbook"] = Plain(_ => Json(new { name = "Wire playbook", shortName = "wire-playbook", purpose = "Checks the wire.", prompt = "Build the deck.", inputs = new[] { new { name = "sprint", description = "The sprint", required = true, example = "Sprint 10" } } })),
        ["list_playbooks"] = Plain(_ => "{}"),
        ["get_playbook"] = Plain(async c => Json(new { playbook = await MadePlaybookAsync(c) })),
        ["update_playbook"] = Plain(async c => Json(new { playbook = await MadePlaybookAsync(c), purpose = "Changed." })),
        ["delete_playbook"] = Plain(async c => Json(new { playbook = await MadePlaybookAsync(c) })),

        // Pages: the cases that name a page make one first and use the id it answers.
        ["create_page"] = Plain(_ => Json(new { name = "Wire page", shortName = "wire-page", purpose = "Checks the wire.", text = "Say it plainly." })),
        ["list_pages"] = Plain(_ => "{}"),
        ["get_page"] = Plain(async c => Json(new { page = await MadePageAsync(c) })),
        ["upload_page_file"] = Plain(async c => Json(new { page = await MadePageAsync(c), filename = "numbers.py" })),
        ["get_page_file"] = Plain(async c => Json(new { file = await MadePageFileAsync(c) })),
        ["try_page"] = Plain(async c => Json(new { page = await MadePageAsync(c), text = "Say it anew.", template = "talk" })),
        ["update_page"] = Plain(async c => Json(new { page = await MadePageAsync(c), purpose = "Changed." })),
        ["delete_page"] = Plain(async c => Json(new { page = await MadePageAsync(c) })),

        // Deck files: update and remove act on a file uploaded first.
        ["upload_deck_file"] = Plain(c => Json(new { deck = c.Deck, name = "worksheet.pdf" })),
        ["list_deck_files"] = Plain(c => Json(new { deck = c.Deck })),
        ["update_deck_file"] = Plain(async c => Json(new { file = await MadeDeckFileAsync(c), note = "Changed." })),
        ["remove_deck_file"] = Plain(async c => Json(new { file = await MadeDeckFileAsync(c) })),
    };

    // One person can't have two folders with the same name, and the cases share a database.
    private static string FolderName() => "Wire " + Guid.NewGuid().ToString("N")[..8];

    // What an agent does before it names a folder: creates one, and the tool under test uses the id that answers.
    private static async Task<string> MadeFolderAsync(McpWireContext context)
    {
        var made = await context.SetUpAsync("create_folder", new { name = FolderName() });
        return made.GetProperty("id").GetString()!;
    }

    // What an agent does before it names a playbook: creates one, and the tool under test uses the id that answers.
    private static async Task<string> MadePlaybookAsync(McpWireContext context)
    {
        var made = await context.SetUpAsync("create_playbook", new
        {
            name = "Wire playbook",
            shortName = "wire-" + Guid.NewGuid().ToString("N")[..8],
            purpose = "Checks the wire.",
            prompt = "Build the deck.",
            inputs = Array.Empty<object>(),
        });
        return made.GetProperty("playbook").GetString()!;
    }

    // What an agent does before it names a page: creates one, and the tool under test uses the id that answers.
    private static async Task<string> MadePageAsync(McpWireContext context)
    {
        var made = await context.SetUpAsync("create_page", new
        {
            name = "Wire page",
            shortName = "wire-" + Guid.NewGuid().ToString("N")[..8],
            purpose = "Checks the wire.",
            text = "Say it plainly.",
        });
        return made.GetProperty("page").GetProperty("id").GetString()!;
    }

    // What an agent does before it names a deck's file: uploads one. A name of its own, as the cases share a deck.
    private static async Task<string> MadeDeckFileAsync(McpWireContext context)
    {
        var started = await context.SetUpAsync("upload_deck_file", new { deck = context.Deck, name = $"wire-{Guid.NewGuid():N}.txt" });
        var uploaded = await context.PutAsync(started.GetProperty("upload_url").GetString()!, "wire");
        return uploaded.GetProperty("file").GetString()!;
    }

    // What an agent does before it reads a file: makes a page, uploads a file by the address it is given and saves it.
    private static async Task<string> MadePageFileAsync(McpWireContext context)
    {
        var page = await MadePageAsync(context);
        var started = await context.SetUpAsync("upload_page_file", new { page, filename = "numbers.py" });
        var file = await context.PutAsync(started.GetProperty("upload_url").GetString()!, "print('hi')");
        var id = file.GetProperty("id").GetString()!;
        await context.SetUpAsync("update_page", new { page, files = new[] { id } });
        return id;
    }

    private static string? HasAGuide(JsonElement result)
        => string.IsNullOrEmpty(result.GetProperty("guide").GetString()) ? "the guide is empty" : null;

    // add_slides answers a success object even when a slide was left out; each entry says ok and, if not, why.
    private static string? StoredEverySlide(JsonElement result)
    {
        var slides = result.GetProperty("slides").EnumerateArray().ToList();
        if (slides.Count == 0)
        {
            return "no slide entries returned";
        }

        var left = slides.FirstOrDefault(s => !s.GetProperty("ok").GetBoolean());
        return left.ValueKind == JsonValueKind.Undefined ? null : $"slide was rejected: {left.GetRawText()}";
    }

    private static McpWireCase Plain(Func<McpWireContext, string> arguments, Func<JsonElement, string?>? resultFailure = null) => new(c => Task.FromResult(arguments(c)), ResultFailure: resultFailure);

    private static McpWireCase Plain(Func<McpWireContext, Task<string>> arguments) => new(arguments);

    private static string Json(object arguments) => JsonSerializer.Serialize(arguments);
}
