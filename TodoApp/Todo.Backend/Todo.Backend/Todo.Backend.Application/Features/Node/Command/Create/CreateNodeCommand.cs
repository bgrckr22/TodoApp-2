using AutoMapper;
using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Node.Command.Create
{
    public sealed record CreateNodeCommand(
           Guid BoardId,
           NodeType Type,
           string? Title,
           string? Content,
           string? Color,
           double PositionX,
           double PositionY,
           double Width,
           double Height,
           Guid? ParentId,
           int? OrderIndex,
           bool? IsCompleted,
           string? ImageUrl,
           int ZIndex,
           DateTime CreatedDate,
           bool IsActive = true
       ) : IRequest<Result<string>>;

    internal sealed class CreateNodeCommandHandler(
       INodeRepository nodeRepository,
       IBoardRepository boardRepository,
       IProjectAccessService projectAccess,
       IUserContext userContext,
       IUnitOfWork unitOfWork,
       IMapper mapper)
       : IRequestHandler<CreateNodeCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(CreateNodeCommand request, CancellationToken cancellationToken)
        {
            if (request == null)
            {
                return Result<string>.Failure("Request is null");
            }

            bool boardExists = await boardRepository.AnyAsync(
                b => b.Id == request.BoardId && b.IsActive,
                cancellationToken);

            if (!boardExists)
            {
                return Result<string>.Failure("Board not found.");
            }

            var access = await projectAccess.GetAccessForBoardAsync(request.BoardId, userContext.UserId, cancellationToken);
            if (access < ProjectAccessLevel.Editor)
                return Result<string>.Failure("You do not have permission to create nodes on this board.");

            Domain.Entities.Node node = mapper.Map<Domain.Entities.Node>(request);

            await nodeRepository.AddAsync(node, cancellationToken);
            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(node.Id.ToString());
        }
    }
}
