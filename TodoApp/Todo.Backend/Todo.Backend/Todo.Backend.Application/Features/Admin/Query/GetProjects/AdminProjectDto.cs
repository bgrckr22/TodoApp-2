using Todo.Backend.Domain.Enums;

namespace Todo.Backend.Application.Features.Admin.Query.GetProjects;

public sealed class AdminProjectDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string OwnerName { get; set; } = string.Empty;
    public ProjectVisibility Visibility { get; set; }
    public bool IsActive { get; set; }
    public int BoardCount { get; set; }
    public int MemberCount { get; set; }
    public DateTime CreatedDate { get; set; }
}
