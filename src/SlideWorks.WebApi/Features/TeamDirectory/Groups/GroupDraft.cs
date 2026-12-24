namespace SlideWorks.WebApi.Features.TeamDirectory.Groups;

// A group's name and members while a PUT or PATCH changes them, before anything is written.
public sealed class GroupDraft(string name, IReadOnlyCollection<string> members)
{
    private readonly HashSet<string> _members = new(members, StringComparer.Ordinal);

    public string Name { get; set; } = name;

    public IReadOnlyCollection<string> Members => _members;

    public void Add(IReadOnlyCollection<string> emails) => _members.UnionWith(emails);

    public void Remove(IReadOnlyCollection<string> emails) => _members.ExceptWith(emails);

    public void Clear() => _members.Clear();

    public void Replace(string newName, IReadOnlyCollection<string> newMembers)
    {
        Name = newName;
        Clear();
        Add(newMembers);
    }
}
