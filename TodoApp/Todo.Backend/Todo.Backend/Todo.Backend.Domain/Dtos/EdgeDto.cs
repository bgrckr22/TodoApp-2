using Todo.Backend.Domain.Enums;

namespace Todo.Backend.Domain.Dtos
{
    public sealed class EdgeDto
    {
        public Guid Id { get; set; }
        public Guid BoardId { get; set; }

        public Guid? SourceNodeId { get; set; }
        public Guid? TargetNodeId { get; set; }

        public double? SourceX { get; set; }
        public double? SourceY { get; set; }
        public double? TargetX { get; set; }
        public double? TargetY { get; set; }

        public string? Color { get; set; }
        public string? Label { get; set; }

        public bool ArrowStart { get; set; }
        public bool ArrowEnd { get; set; }

        public EdgeStyle Style { get; set; }
        public double Thickness { get; set; }

        public DateTime CreatedDate { get; set; }
    }

    public sealed class CreateEdgeDto
    {
        public Guid BoardId { get; set; }
        public Guid? SourceNodeId { get; set; }
        public Guid? TargetNodeId { get; set; }

        public string? Color { get; set; }
        public string? Label { get; set; }
        public bool ArrowStart { get; set; }
        public bool ArrowEnd { get; set; }
        public EdgeStyle Style { get; set; }
        public double Thickness { get; set; }
    }
}