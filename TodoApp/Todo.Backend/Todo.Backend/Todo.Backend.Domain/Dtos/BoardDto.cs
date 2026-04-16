using Todo.Backend.Domain.Dtos;

public sealed class BoardDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = default!;
    public Guid ProjectId { get; set; }
    public string? Color { get; set; }

    public DateTime CreatedDate { get; set; }
    public int NodeCount { get; set; }
    public int EdgeCount { get; set; }
}
public sealed class BoardDetailDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = default!;
    public Guid ProjectId { get; set; }

    public List<NodeDto> Nodes { get; set; } = new();
    public List<EdgeDto> Edges { get; set; } = new();
}
public sealed class CreateBoardDto
{
    public Guid ProjectId { get; set; }
    public string Name { get; set; } = default!;
    public string? Color { get; set; }
}

public sealed class BoardSpaceDto
{
    public Guid BoardId { get; set; }
    public string BoardName { get; set; } = default!;
    public List<NodeDto> Nodes { get; set; } = new();
    public List<EdgeDto> Edges { get; set; } = new();
}