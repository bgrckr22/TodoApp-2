using Todo.Backend.Domain.Dtos;

namespace Todo.Backend.Application.Common.Helpers;

public static class ProjectOrderHelper
{
    /// Reorders dtoList according to a CSV of project GUIDs (the user's saved drag-and-drop
    /// order). Projects not present in the CSV keep their original relative order, appended
    /// after the ones the user has explicitly ordered.
    public static List<ProjectDto> ApplyCustomOrder(List<ProjectDto> dtoList, string? orderCsv)
    {
        if (string.IsNullOrWhiteSpace(orderCsv))
            return dtoList;

        var order = orderCsv
            .Split(',', StringSplitOptions.RemoveEmptyEntries)
            .Select(s => Guid.TryParse(s.Trim(), out var id) ? id : (Guid?)null)
            .Where(id => id is not null)
            .Select(id => id!.Value)
            .ToList();

        var indexById = order
            .Select((id, idx) => (id, idx))
            .ToDictionary(x => x.id, x => x.idx);

        return dtoList
            .OrderBy(d => indexById.TryGetValue(d.Id, out var idx) ? idx : int.MaxValue)
            .ToList();
    }

    /// Serializes an ordered list of project IDs into the CSV format stored on AppUser.
    public static string ToCsv(IEnumerable<Guid> projectIds) =>
        string.Join(",", projectIds);
}
