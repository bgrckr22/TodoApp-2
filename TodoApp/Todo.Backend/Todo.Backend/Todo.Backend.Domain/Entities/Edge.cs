using Todo.Backend.Domain.Enums;

namespace Todo.Backend.Domain.Entities
{
    public class Edge : BaseEntity
    {
        public Guid BoardId { get; set; }
        public Board Board { get; set; } = default!;

        public Guid? SourceNodeId { get; set; }
        public Node? SourceNode { get; set; }

        public Guid? TargetNodeId { get; set; }
        public Node? TargetNode { get; set; }

        public double? SourceX { get; set; }
        public double? SourceY { get; set; }
        public double? TargetX { get; set; }
        public double? TargetY { get; set; }

        public string? Color { get; set; }
        public string? Label { get; set; }

        public bool ArrowStart { get; set; } = false;
        public bool ArrowEnd { get; set; } = true;

        public EdgeStyle Style { get; set; } = EdgeStyle.Bezier;
        public double Thickness { get; set; } = 2;
    }
}