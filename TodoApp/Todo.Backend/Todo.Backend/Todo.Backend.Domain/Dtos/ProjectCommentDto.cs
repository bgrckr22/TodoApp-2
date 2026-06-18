public sealed class ProjectCommentDto
{
    public Guid Id { get; set; }
    public Guid ProjectId { get; set; }
    public Guid? ParentCommentId { get; set; }

    public string Content { get; set; } = string.Empty;

    public Guid AuthorId { get; set; }
    public string AuthorName { get; set; } = string.Empty;
    public string AuthorUserName { get; set; } = string.Empty;
    public string? AuthorAvatarUrl { get; set; }

    // "Owner" | "Editor" | "Viewer" — relative to this project.
    public string AuthorRole { get; set; } = "Viewer";

    public DateTime CreatedDate { get; set; }
    public bool IsEdited { get; set; }

    // Tombstone: soft-deleted but kept so its living replies stay threaded.
    public bool IsDeleted { get; set; }
}
