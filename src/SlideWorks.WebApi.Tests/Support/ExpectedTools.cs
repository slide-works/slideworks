namespace SlideWorks.WebApi.Tests.Support;

// The MCP tools the server registers, in ordinal order. This is the one list a new tool is added to; every test that
// needs the tool names reads it. McpToolListTests.ToolList_WhenServerLists_ShouldMatchExpectedTools is the test that fails
// until the list is updated.
public static class ExpectedTools
{
    public static IReadOnlyList<string> Names { get; } =
    [
        "add_poll_option", "add_slide", "add_slides", "answer_feedback", "chart_guide", "check_deck", "check_layout", "close_open_text", "close_poll", "close_word_cloud", "create_deck", "create_folder", "create_page", "create_playbook", "create_template",
        "data_guide", "delete_deck", "delete_folder", "delete_page", "delete_playbook",
        "delete_slide", "get_deck", "get_deck_url", "get_feedback", "get_page", "get_page_file", "get_playbook", "get_poll_results", "get_questions", "get_template", "get_translation_log", "image_guide", "import_guide", "list_blocks", "list_decks", "list_deleted_decks", "list_layouts",
        "list_pages", "list_palettes", "list_playbooks", "list_templates", "move_slide", "move_to_folder", "open_open_text", "open_poll", "open_word_cloud", "pin_deck", "preview_deck", "publish_template", "rename_folder", "restore_deck", "set_look", "set_notes", "set_parent", "set_parts", "set_sharing", "set_talk_length", "set_title", "set_translations", "translate_slides", "try_page", "update_page", "update_playbook", "update_poll", "update_qa",
        "update_slide", "update_template", "upload_asset", "upload_image", "upload_images", "upload_page_file", "validate_slide",
    ];
}
