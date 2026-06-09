using GenericRepository;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Helpers;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Node.Command.Update
{
    public sealed record UpdateNodeContentCommand(
        Guid Id,
        string? Title,
        string? Content,
        string? Color,
        bool? IsCompleted
    ) : IRequest<Result<string>>;

    public sealed class UpdateNodeContentCommandHandler(
    INodeRepository nodeRepository,
    IProjectAccessService projectAccess,
    IUserContext userContext,
    IUnitOfWork unitOfWork
) : IRequestHandler<UpdateNodeContentCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(UpdateNodeContentCommand request, CancellationToken cancellationToken)
        {
            var node = await nodeRepository
                .WhereWithTracking(n => n.Id == request.Id)
                .FirstOrDefaultAsync(cancellationToken);

            if (node is null)
                return Result<string>.Failure("Node not found");

            var access = await projectAccess.GetAccessForBoardAsync(node.BoardId, userContext.UserId, cancellationToken);
            if (access < ProjectAccessLevel.Editor)
                return Result<string>.Failure("You do not have permission to modify this node.");

            UpdateHelper.SetIfNotNull(request.Title, v => node.Title = v);
            UpdateHelper.SetIfNotNull(request.Content, v => node.Content = v);
            UpdateHelper.SetIfNotNull(request.Color, v => node.Color = v);

            if (request.IsCompleted.HasValue)
                node.IsCompleted = request.IsCompleted.Value;

            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(node.Id.ToString());
        }
    }
}
