using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Entities;

namespace Todo.Backend.Application.Common.Helpers;

public static class ProjectOwnerHelper
{
    /// Resolves and assigns OwnerName on each dto from its owner's full name, since AutoMapper can't
    /// reach across to Identity's AppUser table — without this, ProjectDto.OwnerName stays empty
    /// and the frontend falls back to displaying "Bilinmiyor" (Unknown).
    public static async Task AssignOwnerNamesAsync(
        UserManager<AppUser> userManager,
        IEnumerable<ProjectDto> dtoList,
        CancellationToken cancellationToken)
    {
        var ownerIds = dtoList.Select(d => d.OwnerId).Distinct().ToList();

        var ownerNamesById = await userManager.Users
            .Where(u => ownerIds.Contains(u.Id))
            .Select(u => new { u.Id, u.FirstName, u.LastName })
            .ToDictionaryAsync(u => u.Id, u => string.Join(" ", u.FirstName, u.LastName).Trim(), cancellationToken);

        foreach (var dto in dtoList)
            dto.OwnerName = ownerNamesById.GetValueOrDefault(dto.OwnerId, string.Empty);
    }
}
