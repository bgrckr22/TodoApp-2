namespace Todo.Backend.Application.Common.Helpers;

public static class TagHelper
{
    private static readonly char[] Separators = { ',', '#' };

    /// Normalizes free-form hashtag input ("#tasarım, planlama") into a clean comma-separated string for storage.
    public static string? Normalize(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return null;

        var tags = raw
            .Split(Separators, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(t => t.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        return tags.Count > 0 ? string.Join(',', tags) : null;
    }

    public static List<string> Parse(string? stored)
    {
        if (string.IsNullOrWhiteSpace(stored))
            return new List<string>();

        return stored
            .Split(Separators, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(t => t.Length > 0)
            .ToList();
    }
}
