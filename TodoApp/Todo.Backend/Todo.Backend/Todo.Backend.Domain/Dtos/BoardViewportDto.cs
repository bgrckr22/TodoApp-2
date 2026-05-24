namespace Todo.Backend.Domain.Dtos
{
    public sealed class BoardViewportDto
    {
        public Guid BoardId { get; set; }
        public Guid UserId { get; set; }
        public double OffsetX { get; set; }
        public double OffsetY { get; set; }
        public double ScreenWidth { get; set; }
        public double ScreenHeight { get; set; }
        public double ZoomLevel { get; set; }
    }
    public sealed class BoardSpaceDto
    {
        public Guid BoardId { get; set; }
        public string BoardName { get; set; } = default!;
        public List<NodeDto> Nodes { get; set; } = new();
        public List<EdgeDto> Edges { get; set; } = new();
    }

    public sealed class VisibleCanvasDto
    {
        public List<NodeDto> Nodes { get; set; } = [];
        public List<EdgeDto> Edges { get; set; } = [];
    }
}