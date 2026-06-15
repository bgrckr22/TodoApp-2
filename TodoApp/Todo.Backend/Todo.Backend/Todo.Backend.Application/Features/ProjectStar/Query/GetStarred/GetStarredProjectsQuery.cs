using AutoMapper;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Helpers;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.ProjectStar.Query.GetStarred;

public sealed record GetStarredProjectsQuery() : IRequest<Result<List<ProjectDto>>>;

internal sealed class GetStarredProjectsQueryHandler(
    IProjectStarRepository starRepository,
    UserManager<AppUser> userManager,
    IMapper mapper,
    IUserContext userContext
) : IRequestHandler<GetStarredProjectsQuery, Result<List<ProjectDto>>>
{
    public async Task<Result<List<ProjectDto>>> Handle(GetStarredProjectsQuery request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var starredProjects = await starRepository
            .GetAll()
            .Where(s => s.UserId == callerId && s.IsActive && s.Project.IsActive)
            .OrderByDescending(s => s.CreatedDate)
            .Include(s => s.Project).ThenInclude(p => p.Boards!.Where(b => b.IsActive))
            .Select(s => s.Project)
            .ToListAsync(cancellationToken);

        var dtoList = mapper.Map<List<ProjectDto>>(starredProjects);
        dtoList.ForEach(d => d.IsStarred = true);

        await ProjectOwnerHelper.AssignOwnerNamesAsync(userManager, dtoList, cancellationToken);

        var user = await userManager.FindByIdAsync(callerId.ToString());
        dtoList = ProjectOrderHelper.ApplyCustomOrder(dtoList, user?.StarredProjectOrder);

        return Result<List<ProjectDto>>.Succeed(dtoList);
    }
}
