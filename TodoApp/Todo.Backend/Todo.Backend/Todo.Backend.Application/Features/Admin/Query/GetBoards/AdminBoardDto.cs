namespace Todo.Backend.Application.Features.Admin.Query.GetBoards;

public sealed class AdminBoardDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public Guid ProjectId { get; set; }
    public string ProjectName { get; set; } = string.Empty;
    public bool IsActive { get; set; }
    public int NodeCount { get; set; }
    public DateTime CreatedDate { get; set; }
}
