using Todo.Backend.Domain.Enums;

namespace Todo.Backend.Domain.Entities
{
    public class Node : BaseEntity
    {
        public Guid BoardId { get; set; }
        public Board Board { get; set; } = default!;

        public NodeType Type { get; set; }

        public string? Title { get; set; }   
        public string? Content { get; set; }
        public string? Color { get; set; }

        public double PositionX { get; set; }
        public double PositionY { get; set; }
        public double Width { get; set; }
        public double Height { get; set; }
        public double Rotation { get; set; }
        public int ZIndex { get; set; }
        public ICollection<TodoItem>? TodoItems { get; set; }
        public Guid? ParentId { get; set; }
        public Node? Parent { get; set; }
        public ICollection<Node>? Children { get; set; }

        public int? OrderIndex { get; set; }
        public bool? IsCompleted { get; set; }
        public string? ImageUrl { get; set; }
        public string? Properties { get; set; }

        public ICollection<NodeFile>? Files { get; set; }
    }
}