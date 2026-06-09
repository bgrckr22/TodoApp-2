using AutoMapper;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Board.Query.List
{
    public sealed record ListBoardQuery(Guid ProjectId)
       : IRequest<Result<List<BoardDto>>>;
    public sealed class ListBoardQueryHandler(
        IBoardRepository boardRepository,
        IProjectAccessService projectAccess,
        IUserContext userContext,
        IMapper mapper)
        : IRequestHandler<ListBoardQuery, Result<List<BoardDto>>>
    {
        public async Task<Result<List<BoardDto>>> Handle(
            ListBoardQuery request,
            CancellationToken cancellationToken)
        {
            var access = await projectAccess.GetAccessForProjectAsync(request.ProjectId, userContext.UserId, cancellationToken);
            if (access == ProjectAccessLevel.None)
                return Result<List<BoardDto>>.Failure("Project not found.");

            var boards = await boardRepository
                .GetAll()
                .Where(b => b.ProjectId == request.ProjectId && b.IsActive)
                .OrderByDescending(b => b.CreatedDate)
                .ToListAsync(cancellationToken);

            var dtoList = mapper.Map<List<BoardDto>>(boards);
            return Result<List<BoardDto>>.Succeed(dtoList);
        }
    }

}
