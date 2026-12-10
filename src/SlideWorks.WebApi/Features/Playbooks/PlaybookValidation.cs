using System.Globalization;

namespace SlideWorks.WebApi.Features.Playbooks;

// The rules of a playbook's own fields (C1, C2, D16), with the server's wording. Each check throws a
// PlaybookRefusedException naming the field. The template is checked by the store, which can look it up.
public static class PlaybookValidation
{
    // Every field of a finished playbook. Name and purpose are compared trimmed; the caller stores the trimmed values.
    public static void Check(string name, string shortName, string purpose, string prompt, IReadOnlyList<PlaybookInput> inputs)
    {
        if (name.Trim().Length is 0 or > PlaybookLimits.NAME_MAX)
        {
            throw Refuse(PlaybookErrorCodes.NAME_INVALID, "name", "Give the playbook a name of up to 80 characters.");
        }
        if (!PlaybookLimits.IsShortName(shortName))
        {
            throw Refuse(PlaybookErrorCodes.SHORT_NAME_INVALID, "shortName", "Short names use lowercase letters, digits and hyphens, 2 to 40 characters.");
        }
        if (purpose.Trim().Length is 0 or > PlaybookLimits.PURPOSE_MAX)
        {
            throw Refuse(PlaybookErrorCodes.PURPOSE_INVALID, "purpose", "Say what it is for in up to 160 characters.");
        }
        CheckPrompt(prompt);
        CheckInputs(inputs);
    }

    private static void CheckPrompt(string prompt)
    {
        if (string.IsNullOrWhiteSpace(prompt))
        {
            throw Refuse(PlaybookErrorCodes.PROMPT_INVALID, "prompt", "The prompt is empty.");
        }
        if (prompt.Length > PlaybookLimits.PROMPT_MAX)
        {
            throw Refuse(PlaybookErrorCodes.PROMPT_INVALID, "prompt", $"The prompt is {prompt.Length.ToString("N0", CultureInfo.InvariantCulture)} characters. The limit is 50,000.");
        }
    }

    private static void CheckInputs(IReadOnlyList<PlaybookInput> inputs)
    {
        if (inputs.Count > PlaybookLimits.INPUTS_MAX)
        {
            throw Refuse(PlaybookErrorCodes.INPUTS_INVALID, "inputs", "A playbook can have up to 25 inputs.");
        }
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var input in inputs)
        {
            if (!PlaybookLimits.IsInputName(input.Name) || !seen.Add(input.Name))
            {
                throw Refuse(PlaybookErrorCodes.INPUTS_INVALID, "inputs", "Input names use lowercase letters, digits and underscores, and each name is used once.");
            }
            if (input.Description.Length is 0 or > PlaybookLimits.INPUT_DESCRIPTION_MAX || input.Example.Length > PlaybookLimits.INPUT_EXAMPLE_MAX)
            {
                throw Refuse(PlaybookErrorCodes.INPUTS_INVALID, "inputs", $"Input {input.Name}: descriptions are up to 200 characters and examples up to 120.");
            }
        }
    }

    private static PlaybookRefusedException Refuse(string code, string field, string message) => new(code, field, message);
}
