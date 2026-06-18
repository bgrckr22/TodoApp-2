using AutoMapper;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Helpers;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Project.Query.List
{
    public sealed record ListProjectQuery()
       : IRequest<Result<List<ProjectDto>>>;

    public sealed class ListProjectQueryHandler(
        IProjectRepository projectRepository,
        IProjectMembershipRepository membershipRepository,
        IProjectStarRepository starRepository,
        IProjectCommentRepository commentRepository,
        UserManager<AppUser> userManager,
        IMapper mapper,
        IUserContext userContext)
        : IRequestHandler<ListProjectQuery, Result<List<ProjectDto>>>
    {
        public async Task<Result<List<ProjectDto>>> Handle(
            ListProjectQuery request,
            CancellationToken cancellationToken)
        {
            var userId = userContext.UserId;

            if (userId == Guid.Empty)
                return Result<List<ProjectDto>>.Failure("Unauthorized");

            // IDs of projects the user has accepted membership in (not owned)
            var memberProjectIds = await membershipRepository
                .GetAll()
                .Where(m => m.UserId == userId
                         && m.Status == InvitationStatus.Accepted
                         && m.IsActive)
                .Select(m => m.ProjectId)
                .ToListAsync(cancellationToken);

            var projects = await projectRepository
                .GetAll()
                .Include(p => p.Boards!.Where(b => b.IsActive))
                .Include(p => p.Members)
                .Include(p => p.Stars!.Where(s => s.IsActive))
                .Where(p =>
                    p.IsActive &&
                    (p.OwnerId == userId || memberProjectIds.Contains(p.Id)))
                .OrderByDescending(p => p.CreatedDate)
                .ToListAsync(cancellationToken);

            var starredProjectIds = (await starRepository
                .GetAll()
                .Where(s => s.UserId == userId && s.IsActive)
                .Select(s => s.ProjectId)
                .ToListAsync(cancellationToken))
                .ToHashSet();

            var projectIds = projects.Select(p => p.Id).ToList();
            var commentCounts = await commentRepository
                .GetAll()
                .Where(c => c.IsActive && projectIds.Contains(c.ProjectId))
                .GroupBy(c => c.ProjectId)
                .Select(g => new { ProjectId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.ProjectId, x => x.Count, cancellationToken);

            var dtoList = mapper.Map<List<ProjectDto>>(projects);
            foreach (var dto in dtoList)
            {
                dto.IsStarred = starredProjectIds.Contains(dto.Id);
                dto.MemberCount = projects.First(p => p.Id == dto.Id).Members?
                    .Count(m => m.Status == Domain.Enums.InvitationStatus.Accepted && m.IsActive) ?? 0;
                dto.CommentCount = commentCounts.TryGetValue(dto.Id, out var cc) ? cc : 0;
            }

            await ProjectOwnerHelper.AssignOwnerNamesAsync(userManager, dtoList, cancellationToken);

            var user = await userManager.FindByIdAsync(userId.ToString());
            dtoList = ProjectOrderHelper.ApplyCustomOrder(dtoList, user?.ProjectOrder);

            return Result<List<ProjectDto>>.Succeed(dtoList);
        }
    }
}