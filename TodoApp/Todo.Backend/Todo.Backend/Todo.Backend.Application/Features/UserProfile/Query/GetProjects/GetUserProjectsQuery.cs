using AutoMapper;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Helpers;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.UserProfile.Query.GetProjects;

public sealed record GetUserProjectsQuery(string Username) : IRequest<Result<List<ProjectDto>>>;

internal sealed class GetUserProjectsQueryHandler(
    UserManager<AppUser> userManager,
    IProjectRepository projectRepository,
    IProjectStarRepository starRepository,
    IUserFollowRepository followRepository,
    IMapper mapper,
    IUserContext userContext
) : IRequestHandler<GetUserProjectsQuery, Result<List<ProjectDto>>>
{
    public async Task<Result<List<ProjectDto>>> Handle(GetUserProjectsQuery request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var target = await userManager.Users
            .FirstOrDefaultAsync(u => u.UserName == request.Username && u.IsActive, cancellationToken);

        if (target is null)
            return Result<List<ProjectDto>>.Succeed(new List<ProjectDto>());

        var isFriend = callerId != Guid.Empty && callerId != target.Id &&
            await followRepository.AreMutualFollowersAsync(callerId, target.Id, cancellationToken);

        var projects = await projectRepository
            .GetAll()
            .Include(p => p.Boards!.Where(b => b.IsActive))
            .Where(p => p.IsActive && p.OwnerId == target.Id &&
                (p.Visibility == ProjectVisibility.Public ||
                 (p.Visibility == ProjectVisibility.FriendsOnly && isFriend)))
            .OrderByDescending(p => p.CreatedDate)
            .ToListAsync(cancellationToken);

        var starredProjectIds = callerId == Guid.Empty ? new HashSet<Guid>() :
            (await starRepository.GetAll()
                .Where(s => s.UserId == callerId && s.IsActive)
                .Select(s => s.ProjectId)
                .ToListAsync(cancellationToken))
            .ToHashSet();

        var dtoList = mapper.Map<List<ProjectDto>>(projects);
        foreach (var dto in dtoList)
            dto.IsStarred = starredProjectIds.Contains(dto.Id);

        await ProjectOwnerHelper.AssignOwnerNamesAsync(userManager, dtoList, cancellationToken);

        return Result<List<ProjectDto>>.Succeed(dtoList);
    }
}
