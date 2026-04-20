using GenericRepository;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Helpers;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Node.Command.Update
{
    public sealed record UpdateNodeLayoutCommand(
        Guid Id,
        double? PositionX,
        double? PositionY,
        double? Width,
        double? Height,
        double? Rotation,
        int? ZIndex
    ) : IRequest<Result<string>>;

    public sealed class UpdateNodeLayoutCommandHandler(
        INodeRepository nodeRepository,
        IUnitOfWork unitOfWork
    ) : IRequestHandler<UpdateNodeLayoutCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(UpdateNodeLayoutCommand request, CancellationToken cancellationToken)
        {
            var node = await nodeRepository
                .WhereWithTracking(n => n.Id == request.Id)
                .FirstOrDefaultAsync(cancellationToken);

            if (node is null)
                return Result<string>.Failure("Node not found");

            UpdateHelper.SetIfHasValue(request.PositionX, v => node.PositionX = v);
            UpdateHelper.SetIfHasValue(request.PositionY, v => node.PositionY = v);
            UpdateHelper.SetIfHasValue(request.Width, v => node.Width = v);
            UpdateHelper.SetIfHasValue(request.Height, v => node.Height = v);
            UpdateHelper.SetIfHasValue(request.Rotation, v => node.Rotation = v);
            UpdateHelper.SetIfHasValue(request.ZIndex, v => node.ZIndex = v);

            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(node.Id.ToString());
        }
    }

}
