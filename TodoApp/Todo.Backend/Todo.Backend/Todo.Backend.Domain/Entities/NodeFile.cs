using Todo.Backend.Domain.Abstractions;

namespace Todo.Backend.Domain.Entities;

/// <summary>
/// Stores actual file binary data separately from Node.Content.
/// Node.Content holds only lightweight metadata (filename, mimeType, fileId, size).
/// One node can reference many files; Upload nodes reference exactly one.
/// </summary>
public sealed class NodeFile : BaseEntity
{
    public Guid   NodeId    { get; set; }
    public Node   Node      { get; set; } = default!;

    public string  FileName  { get; set; } = string.Empty;
    public string? MimeType  { get; set; }
    public long    FileSize  { get; set; }   // bytes

    /// <summary>Raw binary — stored as VARBINARY(MAX), ~25% smaller than base64.</summary>
    public byte[]  FileData  { get; set; } = [];

    public DateTime UploadedAt { get; set; } = DateTime.UtcNow;
}
