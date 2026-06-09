using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.NodeFile.Command.Upload;

public sealed record UploadNodeFileCommand(
    Guid   NodeId,
    string FileName,
    string? MimeType,
    string FileDataBase64   // base64-encoded bytes from the browser
) : IRequest<Result<NodeFileDto>>;

public sealed record NodeFileDto(
    Guid    Id,
    Guid    NodeId,
    string  FileName,
    string? MimeType,
    long    FileSize
);

internal sealed class UploadNodeFileCommandHandler(
    INodeFileRepository fileRepo,
    INodeRepository     nodeRepo,
    IProjectAccessService projectAccess,
    IUserContext        userContext,
    IUnitOfWork         unitOfWork
) : IRequestHandler<UploadNodeFileCommand, Result<NodeFileDto>>
{
    private const long MaxBytes = 20 * 1024 * 1024; // 20 MB

    public async Task<Result<NodeFileDto>> Handle(
        UploadNodeFileCommand request,
        CancellationToken     cancellationToken)
    {
        // Verify the node exists
        var node = await nodeRepo.FirstOrDefaultAsync(
            n => n.Id == request.NodeId && n.IsActive, cancellationToken);

        if (node is null)
            return Result<NodeFileDto>.Failure("Node not found.");

        var access = await projectAccess.GetAccessForBoardAsync(node.BoardId, userContext.UserId, cancellationToken);
        if (access < ProjectAccessLevel.Editor)
            return Result<NodeFileDto>.Failure("You do not have permission to upload files to this node.");

        byte[] bytes;
        try   { bytes = Convert.FromBase64String(request.FileDataBase64); }
        catch { return Result<NodeFileDto>.Failure("Invalid base64 payload."); }

        if (bytes.Length > MaxBytes)
            return Result<NodeFileDto>.Failure($"File exceeds the 20 MB limit ({bytes.Length / 1024 / 1024} MB).");

        var file = new Domain.Entities.NodeFile
        {
            NodeId     = request.NodeId,
            FileName   = request.FileName,
            MimeType   = request.MimeType,
            FileSize   = bytes.Length,
            FileData   = bytes,
            UploadedAt = DateTime.UtcNow,
            CreatedDate = DateTime.UtcNow,
            IsActive   = true,
        };

        await fileRepo.AddAsync(file, cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        return Result<NodeFileDto>.Succeed(
            new NodeFileDto(file.Id, file.NodeId, file.FileName, file.MimeType, file.FileSize));
    }
}
