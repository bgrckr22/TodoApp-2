
namespace Todo.Backend.Domain.Entities
{
    public class Project : BaseEntity
    {
        public string Name { get; set; } = default!;
        public string? Description { get; set; }
        public string? CoverImageUrl { get; set; }

        public Guid OwnerId { get; set; }

        public ICollection<Board>? Boards { get; set; }
        //public ICollection<ProjectMembership>? Members { get; set; }
    }
}