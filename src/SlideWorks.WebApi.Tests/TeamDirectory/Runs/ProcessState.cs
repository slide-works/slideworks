namespace SlideWorks.WebApi.Tests.TeamDirectory.Runs;

public static class ProcessState
{
    // A killed process can stay as a zombie until its new parent reaps it.
    public static bool IsAlive(int id)
    {
        try
        {
            return File.ReadAllText($"/proc/{id}/stat").Split(") ")[^1][0] is not ('Z' or 'X');
        }
        catch (IOException)
        {
            return false;
        }
    }
}
