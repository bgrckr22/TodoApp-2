
public abstract class BaseEntity : IEntity
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public DateTime CreatedDate { get; set; } = DateTime.UtcNow;
    public Guid? CreatedBy { get; set; }

    public DateTime? UpdatedDate { get; set; }
    public Guid? UpdatedBy { get; set; }

    public DateTime? DeletedDate { get; set; }
    public Guid? DeletedBy { get; set; }

    public bool IsActive { get; set; } = true;
}