using Todo.Backend.Domain.Enums;

namespace Todo.Backend.Domain.Entities
{
    public class Project : BaseEntity
    {
        public string Name { get; set; } = default!;
        public string? Description { get; set; }
        public string? CoverImageUrl { get; set; }
        public ProjectVisibility Visibility { get; set; }

        // Comma-separated hashtags (e.g. "tasarım,planlama") — kept as a flat string to avoid a junction table for a lightweight feature.
        public string? Tags { get; set; }

        public Guid OwnerId { get; set; }

        public ICollection<Board>? Boards { get; set; }
        public ICollection<ProjectMembership>? Members { get; set; }
        public ICollection<ProjectStar>? Stars { get; set; }
        public ICollection<ProjectComment>? Comments { get; set; }
    }
}