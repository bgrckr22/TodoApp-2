using Todo.Backend.Domain.Abstractions;

namespace Todo.Backend.Domain.Entities;

public sealed class Pet : Entity
{
    public string OwnerId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Species { get; set; } = string.Empty;
    public string? Breed { get; set; }
    public DateOnly? BirthDate { get; set; }
    public bool IsActive { get; set; } = true;
    public List<TrackerDevice> Devices { get; set; } = [];
    public List<Vaccination> Vaccinations { get; set; } = [];
}
