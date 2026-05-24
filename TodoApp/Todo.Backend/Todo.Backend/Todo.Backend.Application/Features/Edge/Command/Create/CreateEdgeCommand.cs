using AutoMapper;
using GenericRepository;
using MediatR;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Edge.Command.Create
{
    public sealed record CreateEdgeCommand(
         Guid BoardId,
         Guid? SourceNodeId,
         Guid? TargetNodeId,
         string? Color,
         string? Label,
         bool ArrowStart,
         bool ArrowEnd,
         int Style,
         double Thickness
     ) : IRequest<Result<Domain.Entities.Edge>>;

    internal sealed class CreateEdgeCommandHandler(
        IEdgeRepository edgeRepository,
        INodeRepository nodeRepository,
        IUnitOfWork unitOfWork)
      : IRequestHandler<CreateEdgeCommand, Result<Domain.Entities.Edge>>
    {
        public async Task<Result<Domain.Entities.Edge>> Handle(
            CreateEdgeCommand request,
            CancellationToken cancellationToken)
        {
            bool sourceExists = await nodeRepository.AnyAsync(
                n => n.Id == request.SourceNodeId && n.IsActive,
                cancellationToken);

            bool targetExists = await nodeRepository.AnyAsync(
                n => n.Id == request.TargetNodeId && n.IsActive,
                cancellationToken);

            if (!sourceExists || !targetExists)
            {
                return Result<Domain.Entities.Edge>.Failure(
                    "Source or Target node not found.");
            }

            var edge = new Domain.Entities.Edge
            {
                BoardId = request.BoardId,

                SourceNodeId = request.SourceNodeId,
                TargetNodeId = request.TargetNodeId,

                Color = request.Color,
                Label = request.Label,

                ArrowStart = request.ArrowStart,
                ArrowEnd = request.ArrowEnd,

                Thickness = request.Thickness,

                Style = (EdgeStyle)request.Style
            };

            await edgeRepository.AddAsync(edge, cancellationToken);

            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<Domain.Entities.Edge>.Succeed(edge);
        }
    }
}