using Todo.Backend.Domain.Abstractions;

namespace Todo.Backend.Domain.Entities;

public sealed class ProjectComment : BaseEntity
{
    public Guid ProjectId { get; set; }
    public Project Project { get; set; } = default!;

    // Self-reference for threaded replies. Null = root comment.
    public Guid? ParentCommentId { get; set; }
    public ProjectComment? Parent { get; set; }
    public ICollection<ProjectComment>? Replies { get; set; }

    public Guid AuthorId { get; set; }
    public AppUser Author { get; set; } = default!;

    public string Content { get; set; } = default!;
}
