using Todo.Backend.Domain.Abstractions;

namespace Todo.Backend.Domain.Entities;

public sealed class Vaccination : Entity
{
    public Guid PetId { get; set; }
    public Pet? Pet { get; set; }
    public string Name { get; set; } = string.Empty;
    public DateOnly AdministeredOn { get; set; }
    public DateOnly? NextDueOn { get; set; }
}
