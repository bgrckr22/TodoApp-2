using Todo.Backend.Domain.Enums;

public class ProjectDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = default!;
    public string? Description { get; set; }
    public string? CoverImageUrl { get; set; }
    public ProjectVisibility Visibility { get; set; }
    public List<string> Tags { get; set; } = new();

    public Guid OwnerId { get; set; }
    public string OwnerName { get; set; } = default!;
    public string OwnerUserName { get; set; } = default!;

    public DateTime CreatedDate { get; set; }
    public int BoardCount { get; set; }
    public int MemberCount { get; set; }
    public int StarCount { get; set; }
    public int CommentCount { get; set; }
    public bool IsStarred { get; set; }
    public List<BoardDto> Boards { get; set; } = new();

}
public sealed class ProjectDetailDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = default!;
    public string? Description { get; set; }
    public string? CoverImageUrl { get; set; }
    public ProjectVisibility Visibility { get; set; }

    public AppUserDto Owner { get; set; } = default!;
    //public List<ProjectMembershipDto> Members { get; set; } = new();
    public List<BoardDto> Boards { get; set; } = new();
}