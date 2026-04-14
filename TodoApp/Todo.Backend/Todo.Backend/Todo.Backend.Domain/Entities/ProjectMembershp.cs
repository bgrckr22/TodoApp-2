//using Todo.Backend.Domain.Abstractions;
//using Todo.Backend.Domain.Enums;
//using Todo.Backend.Domain.Entities;
//using Todo.Backend.Domain.Enums;

//namespace Todo.Backend.Domain.Entities
//{
//    public class ProjectMembership : BaseEntity
//    {
//        public Guid ProjectId { get; set; }
//        public Project Project { get; set; } = default!;

//        public Guid UserId { get; set; }
//        public AppUser User { get; set; } = default!;

//        public ProjectRole Role { get; set; } = ProjectRole.Viewer;
//    }
//}