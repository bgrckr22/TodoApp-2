using Todo.Backend.Domain.Enums;

public sealed class NodeDto
{
    public Guid Id { get; set; }
    public Guid BoardId { get; set; }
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

    public Guid? ParentId { get; set; }
    public int? OrderIndex { get; set; }

    public bool? IsCompleted { get; set; }

    public string? ImageUrl { get; set; }

    public string? Properties { get; set; }

    public DateTime CreatedDate { get; set; }
}

public sealed class CreateNodeDto
{
    public Guid BoardId { get; set; }
    public NodeType Type { get; set; }

    public string? Title { get; set; }
    public string? Content { get; set; }
    public string? Color { get; set; }

    public double PositionX { get; set; }
    public double PositionY { get; set; }
    public double Width { get; set; }
    public double Height { get; set; }

    public Guid? ParentId { get; set; }
    public int? OrderIndex { get; set; }
    public bool? IsCompleted { get; set; }
    public string? ImageUrl { get; set; }
}
public class UpdateNodeLayoutDto
{
    public Guid Id { get; set; }

    public double? PositionX { get; set; }
    public double? PositionY { get; set; }

    public double? Width { get; set; }
    public double? Height { get; set; }

    public double? Rotation { get; set; }

    public int? ZIndex { get; set; }
}
public class UpdateNodeContentDto
{
    public Guid Id { get; set; }

    public string? Title { get; set; }
    public string? Content { get; set; }
    public string? Color { get; set; }

    public bool? IsCompleted { get; set; }

}

public class MoveNodeDto
{
    public Guid NodeId { get; set; }
    public Guid? NewParentId { get; set; }

    public int NewOrderIndex { get; set; }

    public double PositionX { get; set; }
    public double PositionY { get; set; }
}
