using GenericRepository;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Node.Command.Move
{
    public sealed record MoveNodeCommand(
        Guid NodeId,
        Guid? NewParentId,
        int NewOrderIndex,
        double PositionX,
        double PositionY
    ) : IRequest<Result<string>>;


namespace Todo.Backend.Application.Features.Node.Command.Move
    {
        public sealed class MoveNodeCommandHandler(
            INodeRepository nodeRepository,
            IProjectAccessService projectAccess,
            IUserContext userContext,
            IUnitOfWork unitOfWork
        ) : IRequestHandler<MoveNodeCommand, Result<string>>
        {
            public async Task<Result<string>> Handle(MoveNodeCommand request, CancellationToken cancellationToken)
            {
                var node = await nodeRepository
                    .WhereWithTracking(x => x.Id == request.NodeId)
                    .FirstOrDefaultAsync(cancellationToken);

                if (node is null)
                    return Result<string>.Failure("Node not found");

                var access = await projectAccess.GetAccessForBoardAsync(node.BoardId, userContext.UserId, cancellationToken);
                if (access < ProjectAccessLevel.Editor)
                    return Result<string>.Failure("You do not have permission to move this node.");

                var oldParentId = node.ParentId;

                node.ParentId = request.NewParentId;

                node.PositionX = request.PositionX;
                node.PositionY = request.PositionY;

                // Only reorder siblings when there is an actual parent column.
                // Querying with ParentId == null would load ALL free-floating nodes → very slow.
                if (oldParentId != null)
                {
                    var oldSiblings = await nodeRepository
                        .WhereWithTracking(x => x.ParentId == oldParentId && x.Id != node.Id)
                        .ToListAsync(cancellationToken);

                    foreach (var s in oldSiblings.Where(x => x.OrderIndex > node.OrderIndex))
                        s.OrderIndex--;
                }

                int newIndex = 0;
                if (request.NewParentId != null)
                {
                    var newSiblings = await nodeRepository
                        .WhereWithTracking(x => x.ParentId == request.NewParentId && x.Id != node.Id)
                        .OrderBy(x => x.OrderIndex)
                        .ToListAsync(cancellationToken);

                    newIndex = Math.Max(0, request.NewOrderIndex);
                    if (newIndex > newSiblings.Count)
                        newIndex = newSiblings.Count;

                    foreach (var s in newSiblings.Where(x => x.OrderIndex >= newIndex))
                        s.OrderIndex++;
                }

                node.OrderIndex = newIndex;

                await unitOfWork.SaveChangesAsync(cancellationToken);

                return Result<string>.Succeed(node.Id.ToString());
            }
        }
    }

}