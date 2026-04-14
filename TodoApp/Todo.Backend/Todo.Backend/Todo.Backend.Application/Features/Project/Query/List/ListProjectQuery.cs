using AutoMapper;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Repositories;
using Todo.Backend.Domain.Repository;
using TS.Result;

namespace Todo.Backend.Application.Features.Project.Query.List
{
    public sealed record ListProjectQuery(Guid UserId)
      : IRequest<Result<List<ProjectDto>>>;
    public sealed class ListProjectQueryHandler(
        IProjectRepository projectRepository,
        IMapper mapper)
        : IRequestHandler<ListProjectQuery, Result<List<ProjectDto>>>
    {
        public async Task<Result<List<ProjectDto>>> Handle(
            ListProjectQuery request,
            CancellationToken cancellationToken)
        {
            var projects = await projectRepository
                .GetAll()
                .Include(p => p.Boards)
                //.Include(p => p.Memberships)
                .Where(p => p.IsActive &&
                           (p.OwnerId == request.UserId 
                           //|| p.Memberships.Any(m => m.UserId == request.UserId)
                           ))
                .OrderByDescending(p => p.CreatedDate)
                .ToListAsync(cancellationToken);    

            var dtoList = mapper.Map<List<ProjectDto>>(projects);
            return Result<List<ProjectDto>>.Succeed(dtoList);
        }
    }
}