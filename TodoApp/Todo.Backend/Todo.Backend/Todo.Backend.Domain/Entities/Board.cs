using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Entities;

public class Board : BaseEntity
{
    public string Name { get; set; } = default!;

    public Guid ProjectId { get; set; }
    public Project Project { get; set; } = default!;

    public ICollection<BoardViewport>? Viewports { get; set; }
    public ICollection<Node>? Nodes { get; set; }
    public ICollection<Edge>? Edges { get; set; }
}

