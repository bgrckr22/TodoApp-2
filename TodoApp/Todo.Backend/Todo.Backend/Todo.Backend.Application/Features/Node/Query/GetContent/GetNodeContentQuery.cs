using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Node.Query.GetContent;

public sealed record GetNodeContentQuery(Guid Id) : IRequest<Result<string?>>;

internal sealed class GetNodeContentQueryHandler(
    INodeRepository nodeRepository,
    IProjectAccessService projectAccess,
    IUserContext userContext
) : IRequestHandler<GetNodeContentQuery, Result<string?>>
{
    public async Task<Result<string?>> Handle(GetNodeContentQuery request, CancellationToken cancellationToken)
    {
        var node = await nodeRepository.FirstOrDefaultAsync(
            n => n.Id == request.Id && n.IsActive, cancellationToken);

        if (node is null)
            return Result<string?>.Failure("Node not found.");

        var access = await projectAccess.GetAccessForBoardAsync(node.BoardId, userContext.UserId, cancellationToken);
        if (access == ProjectAccessLevel.None)
            return Result<string?>.Failure("Node not found.");

        return Result<string?>.Succeed(node.Content);
    }
}
