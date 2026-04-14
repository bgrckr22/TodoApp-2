using AutoMapper;
using GenericRepository;
using MediatR;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Edge.Command.Create
{
    public sealed record CreateEdgeCommand(
          Guid BoardId,
          Guid SourceNodeId,
          Guid TargetNodeId,
          string? Label,
          string? Color,
          string? PathData,
          DateTime CreatedDate,
          bool IsActive = true
      ) : IRequest<Result<string>>;

    internal sealed class CreateEdgeCommandHandler(
        IEdgeRepository edgeRepository,
        INodeRepository nodeRepository,
        IUnitOfWork unitOfWork,
        IMapper mapper)
        : IRequestHandler<CreateEdgeCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(CreateEdgeCommand request, CancellationToken cancellationToken)
        {
            if (request == null)
            {
                return Result<string>.Failure("Request is null");
            }

            bool sourceExists = await nodeRepository.AnyAsync(
                n => n.Id == request.SourceNodeId && n.IsActive,
                cancellationToken);

            bool targetExists = await nodeRepository.AnyAsync(
                n => n.Id == request.TargetNodeId && n.IsActive,
                cancellationToken);

            if (!sourceExists || !targetExists)
            {
                return Result<string>.Failure("Source or Target node not found.");
            }

            Domain.Entities.Edge edge = mapper.Map<Domain.Entities.Edge>(request);

            await edgeRepository.AddAsync(edge, cancellationToken);
            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(edge.Id.ToString());
        }
    }
}
