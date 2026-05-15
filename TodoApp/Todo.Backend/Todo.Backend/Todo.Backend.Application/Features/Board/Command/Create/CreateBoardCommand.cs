using AutoMapper;
using GenericRepository;
using MediatR;
using Todo.Backend.Domain.Repositories;
using TS.Result;

    public sealed record CreateBoardCommand(
      Guid ProjectId,
      string Name,
      string? Description,
      DateTime CreatedDate,
      bool IsActive = true
  ) : IRequest<Result<string>>;

    internal sealed class CreateBoardCommandHandler(
       IBoardRepository boardRepository,
       IProjectRepository projectRepository,
       IUnitOfWork unitOfWork,
       IMapper mapper)
       : IRequestHandler<CreateBoardCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(CreateBoardCommand request, CancellationToken cancellationToken)
        {
            if (request == null)
            {
                return Result<string>.Failure("Request is null");
            }

            bool projectExists = await projectRepository.AnyAsync(
                p => p.Id == request.ProjectId && p.IsActive,
                cancellationToken);

            if (!projectExists)
            {
                return Result<string>.Failure("Project not found.");
            }

            Board board = mapper.Map<Board>(request);

            await boardRepository.AddAsync(board, cancellationToken);
            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(board.Id.ToString());
        }
    }
