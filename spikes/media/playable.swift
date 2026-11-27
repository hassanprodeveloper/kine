// S3.3: AVFoundation playability check (Q-S-r17). Usage: swift spikes/media/playable.swift <file>
import AVFoundation
import CoreMedia
import Foundation

guard CommandLine.arguments.count > 1 else {
    FileHandle.standardError.write("usage: playable.swift <file>\n".data(using: .utf8)!)
    exit(2)
}
let asset = AVURLAsset(url: URL(fileURLWithPath: CommandLine.arguments[1]))
let sem = DispatchSemaphore(value: 0)
var playable = false
var codec = "none"
var duration = 0.0
Task {
    do {
        playable = try await asset.load(.isPlayable)
        duration = try await asset.load(.duration).seconds
        if let t = try await asset.loadTracks(withMediaType: .video).first {
            let descs = try await t.load(.formatDescriptions)
            if let d = descs.first {
                let c = CMFormatDescriptionGetMediaSubType(d)
                let bytes = [24, 16, 8, 0].map { UInt8((c >> UInt32($0)) & 0xFF) }
                codec = String(bytes: bytes, encoding: .ascii) ?? "\(c)"
            }
        }
    } catch {
        FileHandle.standardError.write("error: \(error)\n".data(using: .utf8)!)
    }
    sem.signal()
}
sem.wait()
print("isPlayable=\(playable) codec=\(codec) duration=\(String(format: "%.2f", duration))")
exit(playable ? 0 : 1)
