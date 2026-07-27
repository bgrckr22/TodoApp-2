using MediatR;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Infrastructure.Context;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers;

/// <summary>PetTrack business API: pets, health records, appointments, activity and alerts.</summary>
public sealed class PetTrackController(IMediator mediator, ApplicationDbContext db) : ApiController(mediator)
{
    private const int LowActivityThreshold = 1500;
    private const decimal CriticalTemperatureThreshold = 39.0m;

    [HttpGet]
    public async Task<IActionResult> GetDashboard(CancellationToken cancellationToken)
    {
        var ownerId = GetOwnerId();
        var pets = await db.Pets.Where(p => p.OwnerId == ownerId && p.IsActive)
            .Select(p => new { p.Id, p.Name, p.Species, VaccinationCount = p.Vaccinations.Count })
            .ToListAsync(cancellationToken);
        var alerts = await db.Alerts.Where(a => a.Pet!.OwnerId == ownerId && !a.IsAcknowledged)
            .OrderByDescending(a => a.CreatedAtUtc).Take(20).ToListAsync(cancellationToken);
        return Ok(new { pets, alerts });
    }

    [HttpPost]
    public async Task<IActionResult> CreatePet(CreatePetRequest request, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Name) || string.IsNullOrWhiteSpace(request.Species))
            return BadRequest("Pet name and species are required.");
        var pet = new Pet { OwnerId = GetOwnerId(), Name = request.Name.Trim(), Species = request.Species.Trim(), Breed = request.Breed?.Trim(), BirthDate = request.BirthDate };
        db.Pets.Add(pet);
        await db.SaveChangesAsync(cancellationToken);
        return CreatedAtAction(nameof(GetDashboard), new { pet.Id }, pet);
    }

    [HttpPost]
    public async Task<IActionResult> RegisterDevice(RegisterDeviceRequest request, CancellationToken cancellationToken)
    {
        var pet = await FindOwnedPet(request.PetId, cancellationToken);
        if (pet is null) return NotFound("Pet not found.");
        if (string.IsNullOrWhiteSpace(request.DeviceCode)) return BadRequest("Device code is required.");
        if (await db.TrackerDevices.AnyAsync(d => d.DeviceCode == request.DeviceCode, cancellationToken)) return Conflict("This device is already registered.");
        var device = new TrackerDevice { PetId = pet.Id, DeviceCode = request.DeviceCode.Trim() };
        db.TrackerDevices.Add(device);
        await db.SaveChangesAsync(cancellationToken);
        return Ok(device);
    }

    [HttpPost]
    public async Task<IActionResult> AddActivity(AddActivityRequest request, CancellationToken cancellationToken)
    {
        var device = await db.TrackerDevices.Include(d => d.Pet).SingleOrDefaultAsync(d => d.Id == request.TrackerDeviceId && d.IsActive, cancellationToken);
        if (device?.Pet?.OwnerId != GetOwnerId()) return NotFound("Active tracker device not found.");
        if (request.StepCount < 0 || request.TemperatureCelsius <= 0) return BadRequest("Activity values are invalid.");

        db.ActivityRecords.Add(new ActivityRecord { TrackerDeviceId = device.Id, StepCount = request.StepCount, TemperatureCelsius = request.TemperatureCelsius, RecordedAtUtc = request.RecordedAtUtc ?? DateTime.UtcNow });
        var generatedAlerts = new List<Alert>();
        if (request.StepCount < LowActivityThreshold)
            generatedAlerts.Add(new Alert { PetId = device.PetId, Type = "LowActivity", Severity = "Warning", Message = $"{device.Pet.Name} has low activity ({request.StepCount} steps)." });
        if (request.TemperatureCelsius > CriticalTemperatureThreshold)
            generatedAlerts.Add(new Alert { PetId = device.PetId, Type = "CriticalTemperature", Severity = "Critical", Message = $"CRITICAL ALARM: {device.Pet.Name}'s temperature is {request.TemperatureCelsius:0.0}°C." });
        db.Alerts.AddRange(generatedAlerts);
        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { message = generatedAlerts.Any(a => a.Severity == "Critical") ? "CRITICAL ALARM SENT" : "Activity saved.", alerts = generatedAlerts });
    }

    [HttpPost]
    public async Task<IActionResult> AddAppointment(AddAppointmentRequest request, CancellationToken cancellationToken)
    {
        var pet = await FindOwnedPet(request.PetId, cancellationToken);
        if (pet is null) return NotFound("Pet not found.");
        if (string.IsNullOrWhiteSpace(request.Reason)) return BadRequest("Appointment reason is required.");
        var conflicts = await db.VeterinaryAppointments.AnyAsync(a => a.PetId == request.PetId && a.StartsAtUtc == request.StartsAtUtc, cancellationToken);
        if (conflicts) return Conflict("Business rule violation: this pet already has an appointment at this time.");
        var appointment = new VeterinaryAppointment { PetId = pet.Id, StartsAtUtc = request.StartsAtUtc, Reason = request.Reason.Trim() };
        db.VeterinaryAppointments.Add(appointment);
        await db.SaveChangesAsync(cancellationToken);
        return Ok(appointment);
    }

    [HttpPost]
    public async Task<IActionResult> AddVaccination(AddVaccinationRequest request, CancellationToken cancellationToken)
    {
        var pet = await FindOwnedPet(request.PetId, cancellationToken);
        if (pet is null) return NotFound("Pet not found.");
        if (string.IsNullOrWhiteSpace(request.Name)) return BadRequest("Vaccination name is required.");
        var vaccination = new Vaccination { PetId = pet.Id, Name = request.Name.Trim(), AdministeredOn = request.AdministeredOn, NextDueOn = request.NextDueOn };
        db.Vaccinations.Add(vaccination);
        await db.SaveChangesAsync(cancellationToken);
        return Ok(vaccination);
    }

    [HttpGet]
    public async Task<IActionResult> GetHealthiestPets(CancellationToken cancellationToken)
    {
        var ownerId = GetOwnerId();
        var report = await db.Pets.Where(p => p.OwnerId == ownerId && p.IsActive)
            .Select(p => new { p.Id, p.Name, p.Species, VaccinationCount = p.Vaccinations.Count, CriticalAlertCount = db.Alerts.Count(a => a.PetId == p.Id && a.Severity == "Critical") })
            .OrderByDescending(p => p.VaccinationCount).ThenBy(p => p.Name).ToListAsync(cancellationToken);
        return Ok(report);
    }

    [HttpGet]
    public async Task<IActionResult> GetPetDetails(Guid petId, CancellationToken cancellationToken)
    {
        var pet = await db.Pets.Where(p => p.Id == petId && p.OwnerId == GetOwnerId() && p.IsActive)
            .Select(p => new
            {
                p.Id, p.Name, p.Species, p.Breed, p.BirthDate,
                Devices = p.Devices.Select(d => new { d.Id, d.DeviceCode, d.IsActive }),
                Vaccinations = p.Vaccinations.OrderByDescending(v => v.AdministeredOn),
                Appointments = db.VeterinaryAppointments.Where(a => a.PetId == p.Id).OrderBy(a => a.StartsAtUtc),
                Alerts = db.Alerts.Where(a => a.PetId == p.Id).OrderByDescending(a => a.CreatedAtUtc).Take(20)
            }).SingleOrDefaultAsync(cancellationToken);
        return pet is null ? NotFound("Pet not found.") : Ok(pet);
    }

    [HttpPost]
    public async Task<IActionResult> AcknowledgeAlert(AcknowledgeAlertRequest request, CancellationToken cancellationToken)
    {
        var alert = await db.Alerts.Include(a => a.Pet).SingleOrDefaultAsync(a => a.Id == request.AlertId && a.Pet!.OwnerId == GetOwnerId(), cancellationToken);
        if (alert is null) return NotFound("Alert not found.");
        alert.IsAcknowledged = true;
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPost]
    public async Task<IActionResult> SeedDemoData(CancellationToken cancellationToken)
    {
        var ownerId = GetOwnerId();
        if (await db.Pets.AnyAsync(p => p.OwnerId == ownerId, cancellationToken))
            return Conflict("Demo data can only be added to an empty account.");

        var findik = new Pet { OwnerId = ownerId, Name = "Fındık", Species = "Köpek", Breed = "Golden Retriever" };
        var mirnav = new Pet { OwnerId = ownerId, Name = "Mırnav", Species = "Kedi", Breed = "Tekir" };
        var pasa = new Pet { OwnerId = ownerId, Name = "Paşa", Species = "Köpek", Breed = "Beagle" };
        var tracker = new TrackerDevice { Pet = mirnav, DeviceCode = "PT-MIRNAV-002" };
        db.AddRange(findik, mirnav, pasa, tracker);
        db.AddRange(
            new Vaccination { Pet = pasa, Name = "Kuduz", AdministeredOn = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(-3)) },
            new Vaccination { Pet = pasa, Name = "Karma", AdministeredOn = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(-2)) },
            new VeterinaryAppointment { Pet = findik, StartsAtUtc = DateTime.UtcNow.AddDays(1), Reason = "Genel kontrol" },
            new ActivityRecord { TrackerDevice = tracker, StepCount = 1000, TemperatureCelsius = 39.5m });
        db.Alerts.AddRange(
            new Alert { Pet = mirnav, Type = "LowActivity", Severity = "Warning", Message = "Mırnav has low activity (1000 steps)." },
            new Alert { Pet = mirnav, Type = "CriticalTemperature", Severity = "Critical", Message = "CRITICAL ALARM: Mırnav's temperature is 39.5 C." });
        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { message = "PetTrack sample data has been created." });
    }

    [HttpGet]
    public async Task<IActionResult> GetAlerts(CancellationToken cancellationToken) => Ok(await db.Alerts.Where(a => a.Pet!.OwnerId == GetOwnerId()).OrderByDescending(a => a.CreatedAtUtc).ToListAsync(cancellationToken));

    private string GetOwnerId() => User.FindFirst("Id")?.Value ?? throw new UnauthorizedAccessException();
    private Task<Pet?> FindOwnedPet(Guid petId, CancellationToken ct) => db.Pets.SingleOrDefaultAsync(p => p.Id == petId && p.OwnerId == GetOwnerId() && p.IsActive, ct);
}

public sealed record CreatePetRequest(string Name, string Species, string? Breed, DateOnly? BirthDate);
public sealed record RegisterDeviceRequest(Guid PetId, string DeviceCode);
public sealed record AddActivityRequest(Guid TrackerDeviceId, int StepCount, decimal TemperatureCelsius, DateTime? RecordedAtUtc);
public sealed record AddAppointmentRequest(Guid PetId, DateTime StartsAtUtc, string Reason);
public sealed record AddVaccinationRequest(Guid PetId, string Name, DateOnly AdministeredOn, DateOnly? NextDueOn);
public sealed record AcknowledgeAlertRequest(Guid AlertId);
