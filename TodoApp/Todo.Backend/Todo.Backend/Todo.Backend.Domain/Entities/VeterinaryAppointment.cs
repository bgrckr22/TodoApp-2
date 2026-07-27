using Todo.Backend.Domain.Abstractions;

namespace Todo.Backend.Domain.Entities;

public sealed class VeterinaryAppointment : Entity
{
    public Guid PetId { get; set; }
    public Pet? Pet { get; set; }
    public DateTime StartsAtUtc { get; set; }
    public string Reason { get; set; } = string.Empty;
}
