using Todo.Backend.Domain.Abstractions;

namespace Todo.Backend.Domain.Entities;

public sealed class TrackerDevice : Entity
{
    public Guid PetId { get; set; }
    public Pet? Pet { get; set; }
    public string DeviceCode { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
}
