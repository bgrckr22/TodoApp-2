using Todo.Backend.Domain.Abstractions;

namespace Todo.Backend.Domain.Entities;

public sealed class ActivityRecord : Entity
{
    public Guid TrackerDeviceId { get; set; }
    public TrackerDevice? TrackerDevice { get; set; }
    public int StepCount { get; set; }
    public decimal TemperatureCelsius { get; set; }
    public DateTime RecordedAtUtc { get; set; } = DateTime.UtcNow;
}
